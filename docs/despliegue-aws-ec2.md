# Canal de Denuncias en AWS: EC2 + RDS + S3 (sin CloudFront)

Guía paso a paso para montar el canal para **clientes reales** en AWS, región **Virginia (us-east-1)**:

```
Usuarios ─► Elastic IP ─► EC2 (subred pública, solo 80/443)
                          └ Caddy (HTTPS) → nginx (frontend) → backend
                                   │
                                   ├─► RDS PostgreSQL (subred privada, cifrado)
                                   └─► S3 evidencias (privado, cifrado) + GuardDuty (antivirus)
```

- Costo aproximado: **US$ 40–50 al mes**.
- Para agregar CloudFront delante (menor latencia desde Chile y WAF), sigue después
  [despliegue-aws-cloudfront.md](despliegue-aws-cloudfront.md). Esa guía parte de esta.
- Para una demo sin datos reales basta con [despliegue-demo-ec2.md](despliegue-demo-ec2.md).

> Los ejemplos usan el dominio `demo.2sier.com`. Cámbialo por el tuyo en todos los pasos.

---

## 0. Antes de empezar

- Cuenta de AWS con **MFA en el usuario raíz**. El usuario raíz no se usa para el trabajo diario: crea un usuario en
  IAM Identity Center con permisos de administrador y entra con él.
- Arriba a la derecha de la consola, la región **US East (N. Virginia) us-east-1**. Todo se crea ahí.
- Acceso al DNS del dominio (cPanel → *Zone Editor*).
- Acceso de lectura al repositorio en GitHub.

---

## 1. Red (VPC)

**VPC → Create VPC → "VPC and more"**:

| Campo | Valor |
|---|---|
| Name | `canal` |
| IPv4 CIDR | `10.0.0.0/16` |
| Availability Zones | **2** (RDS las exige aunque uses una sola) |
| Public subnets | **2** |
| Private subnets | **2** |
| NAT gateways | **None** (no se necesita y cuesta unos US$ 33 al mes) |
| VPC endpoints | **S3 Gateway** (gratis: el tráfico a S3 no sale a internet) |

### Security Groups (VPC → Security groups → Create)

**`canal-web`** (para el EC2), en la VPC `canal`:

| Entrada | Puerto | Origen | Para qué |
|---|---|---|---|
| HTTP | 80 | `0.0.0.0/0` | Certificado de Let's Encrypt y redirección a HTTPS |
| HTTPS | 443 | `0.0.0.0/0` | El canal |

**Sin puerto 22.** Al servidor se entra con Session Manager (paso 3). La salida queda como viene (todo permitido).

**`canal-db`** (para RDS):

| Entrada | Puerto | Origen |
|---|---|---|
| PostgreSQL | 5432 | el Security Group **`canal-web`** (no una IP) |

---

## 2. Rol del servidor (IAM)

**IAM → Roles → Create role → AWS service → EC2**. Nombre: `canal-ec2`.

1. Agrega la política administrada **`AmazonSSMManagedInstanceCore`**, para entrar sin SSH.
2. Crea una política en línea `canal-s3`. El nombre del bucket se define en el paso 5; usa ese mismo:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::canal-denuncias-archivos-2sier/*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::canal-denuncias-archivos-2sier"
    }
  ]
}
```

El backend toma las credenciales de este rol: **no se ponen llaves de AWS en el `.env`**.

---

## 3. Servidor (EC2)

**EC2 → Launch instance**:

| Campo | Valor |
|---|---|
| Name | `canal-prod` |
| AMI | **Ubuntu Server 24.04 LTS**, arquitectura **64-bit (Arm)** |
| Instance type | **t4g.small** (2 vCPU, 2 GB) |
| Key pair | **Proceed without a key pair** (se entra con Session Manager) |
| Network | VPC `canal`, una **subred pública**, *Auto-assign public IP*: Enable |
| Security group | `canal-web` |
| Storage | **30 GB gp3**, *Encrypted*: **Yes** |
| Advanced → IAM instance profile | `canal-ec2` |
| Advanced → Credit specification | **Unlimited** (no se pone lento cuando se acaban los créditos de CPU) |
| Advanced → Termination protection | **Enable** |
| Advanced → Metadata version | **V2 only (token required)** |

Después de crearlo:

1. **Elastic IP:** EC2 → Elastic IPs → *Allocate*, luego *Associate* con `canal-prod`. Esa IP no cambia nunca.
2. **Auto-recovery:** selecciona la instancia → *Actions → Instance settings → Change auto-recovery behavior* →
   **Default (on)**.

### Entrar al servidor

EC2 → la instancia → **Connect → Session Manager → Connect**. Se abre una terminal en el navegador.

```bash
sudo -i
apt update && apt upgrade -y
# Docker y Docker Compose
curl -fsSL https://get.docker.com | sh
docker compose version     # debe ser 2.24 o superior
# Zona horaria de Chile (para leer los registros)
timedatectl set-timezone America/Santiago
```

---

## 4. Base de datos (RDS)

**RDS → Subnet groups → Create**: nombre `canal-db`, VPC `canal`, las **2 subredes privadas**.

**RDS → Create database → Standard create**:

| Campo | Valor |
|---|---|
| Engine | **PostgreSQL 17** |
| Templates | **Production** (después ajusta lo de abajo) |
| Availability | **Single-AZ DB instance** (se puede pasar a Multi-AZ más adelante sin migrar) |
| DB instance identifier | `canal-db` |
| Master username | `canal` |
| Credentials management | **Self managed**, con una contraseña larga (`openssl rand -base64 32`). Anótala para el `.env` |
| Instance class | **db.t4g.micro** (o `db.t4g.small` con varios clientes) |
| Storage | gp3, **20 GB**, *Storage autoscaling* hasta 100 GB |
| Connectivity | VPC `canal`, subnet group `canal-db`, **Public access: No**, Security group: **`canal-db`** (quita *default*) |
| Database authentication | Password authentication |
| Additional → Initial database name | (vacío: el canal crea sus bases solo) |
| Backup retention | **14 días** (o más) |
| Encryption | **Enable** (clave `aws/rds`) |
| Deletion protection | **Enable** |
| Performance Insights | Activado, 7 días (gratis) |

**Forzar conexiones cifradas:** RDS → *Parameter groups* → *Create*, familia `postgres17`, nombre `canal-pg17`.
Edita **`rds.force_ssl` = 1**. Luego RDS → `canal-db` → *Modify* → *DB parameter group*: `canal-pg17` → *Apply
immediately* y reinicia la base (*Actions → Reboot*).

Anota el **Endpoint** (RDS → `canal-db` → *Connectivity*). Algo como `canal-db.xxxx.us-east-1.rds.amazonaws.com`.

> El canal crea una base por empresa (`tenant_<slug>`) y la global (`canal_global`). Por eso el usuario `canal`
> necesita permiso para crear bases, y el usuario maestro de RDS lo tiene.

---

## 5. Archivos (S3) y antivirus (GuardDuty)

**S3 → Create bucket**:

| Campo | Valor |
|---|---|
| Region | us-east-1 |
| Name | `canal-denuncias-archivos-2sier` (debe ser único en el mundo; igual que en el paso 2) |
| Object Ownership | ACLs disabled |
| Block all public access | **Activado** (las cuatro casillas) |
| Bucket Versioning | **Enable** (protege contra borrados por error) |
| Default encryption | SSE-S3 |

**Reglas de ciclo de vida** (bucket → *Management → Create lifecycle rule*): "Expire noncurrent versions after 30
days". Las versiones viejas no se acumulan para siempre.

**Antivirus:** GuardDuty → *Enable GuardDuty* (protege toda la cuenta), y luego **Malware Protection for S3 →
Enable** en el bucket `canal-denuncias-archivos-2sier`, opción **"Tag objects"**. Los archivos con virus quedan
marcados (`GuardDutyMalwareScanStatus = THREATS_FOUND`). Configura un aviso por correo con EventBridge (paso 9).

---

## 6. Descargar el canal y configurarlo

En la terminal de Session Manager (como `root`):

```bash
mkdir -p /opt && cd /opt
git clone https://github.com/ACME-BEEHIVES/canaletica.git canal
cd /opt/canal

# Certificado de Amazon RDS: el backend verifica que de verdad habla con tu base de datos.
mkdir -p certs
curl -fsSL -o certs/rds-bundle.pem https://truststore.pki.rds.amazonaws.com/us-east-1/us-east-1-bundle.pem

cp .env.example .env
chmod 600 .env
```

Genera los secretos (cada línea da un valor distinto):

```bash
openssl rand -base64 48   # JWT_SECRET
openssl rand -base64 48   # MFA_ENCRYPTION_KEY
openssl rand -base64 48   # SETTINGS_ENCRYPTION_KEY
```

Edita el `.env` (`nano .env`) y deja **estos valores** (el resto como viene):

```bash
# Base de datos (RDS)
DB_HOST=canal-db.xxxx.us-east-1.rds.amazonaws.com
DB_PORT=5432
DB_USER=canal
DB_PASSWORD=la-contraseña-del-paso-4
DB_SSL=true
DB_SSL_CA_FILE=/app/certs/rds-bundle.pem

# Secretos (los del comando anterior). Guarda una copia en un gestor de contraseñas:
# si se pierden MFA_ENCRYPTION_KEY o SETTINGS_ENCRYPTION_KEY, no se pueden leer el 2FA ni las claves SMTP guardadas.
JWT_SECRET=...
MFA_ENCRYPTION_KEY=...
SETTINGS_ENCRYPTION_KEY=...

# Dirección del canal
DOMAIN=demo.2sier.com
CADDY_TLS=dominio
APP_URL=https://demo.2sier.com
CORS_ORIGIN=https://demo.2sier.com
# Dos proxies delante del backend (Caddy y nginx): así se obtiene la IP real para los límites de intentos.
TRUST_PROXY=2

# Archivos en S3 (las credenciales vienen del rol del EC2)
STORAGE_DRIVER=s3
S3_BUCKET=canal-denuncias-archivos-2sier
S3_REGION=us-east-1

# Primer administrador de la consola: correo real y contraseña fuerte (cámbiala al primer ingreso)
GLOBAL_ADMIN_EMAIL=tu-correo@2sier.com
GLOBAL_ADMIN_PASSWORD=una-contraseña-larga-y-única
GLOBAL_ADMIN_NAME=Administrador BeeHives
```

> **Correo:** el SMTP de la plataforma se configura después desde la consola (`/admin/mail`), por ejemplo cPanel
> `mail.2sier.com`, puerto **465**, SSL. AWS bloquea el puerto 25 de salida en EC2; el 465 y el 587 funcionan.

---

## 7. Dominio y arranque

1. En cPanel → *Zone Editor*: registro **A** `demo.2sier.com` → la **Elastic IP** del paso 3. Espera a que
   `nslookup demo.2sier.com` responda la IP nueva.
2. Levanta el canal **con los dos archivos** (el segundo apaga el PostgreSQL local y usa RDS):

```bash
cd /opt/canal
docker compose -f docker-compose.prod.yml -f docker-compose.aws.yml up -d --build
docker compose -f docker-compose.prod.yml -f docker-compose.aws.yml logs -f backend   # Ctrl+C para salir
```

En el registro debe aparecer la aplicación de las migraciones y el servidor escuchando. Caddy pide solo el certificado
de Let's Encrypt.

Atajo para no escribir los archivos cada vez:

```bash
echo 'alias canal="docker compose -f /opt/canal/docker-compose.prod.yml -f /opt/canal/docker-compose.aws.yml"' >> ~/.bashrc
source ~/.bashrc
canal ps
```

3. Abre `https://demo.2sier.com/admin/login`, entra con el administrador del `.env`, **cambia la contraseña** y
   activa el **2FA**.
4. Configura el SMTP en `/admin/mail` y envía un correo de prueba.

---

## 8. Comprobaciones

```bash
# HTTPS válido y cabeceras de seguridad
curl -sI https://demo.2sier.com | head -20
# La base no es accesible desde internet: este comando, ejecutado desde TU computador, debe fallar
#   psql -h canal-db.xxxx.us-east-1.rds.amazonaws.com -U canal
```

- Crea una **empresa de prueba**, sube un archivo en una denuncia y revisa que aparezca en el bucket. Después
  bórrala. Nunca pruebes con empresas reales.
- Revisa en el bucket → objeto → *Tags* que GuardDuty lo marcó como `NO_THREATS_FOUND`.

---

## 9. Alarmas y respaldos

**Avisos por correo:** SNS → *Topics → Create* `canal-alertas` (Standard) → *Create subscription* → Email → tu
correo. Confirma el correo que llega.

**CloudWatch → Alarms → Create alarm** (acción: enviar a `canal-alertas`):

| Métrica | Condición |
|---|---|
| EC2 `StatusCheckFailed` | ≥ 1 durante 2 minutos |
| EC2 `CPUUtilization` | > 80 % durante 15 minutos |
| RDS `CPUUtilization` | > 80 % durante 15 minutos |
| RDS `FreeStorageSpace` | < 4 GB |
| RDS `FreeableMemory` | < 100 MB |

Para la alarma de **disco del EC2** hace falta el agente de CloudWatch. Opcional: instálalo con *Systems Manager →
Quick Setup → Host management*.

**Virus detectados:** EventBridge → *Rules → Create*. Patrón: origen `aws.guardduty`, tipo de detalle *GuardDuty
Malware Protection Object Scan Result*. Destino: `canal-alertas`.

**Respaldos:**

- RDS ya guarda respaldos automáticos de 14 días, con restauración a cualquier minuto.
- **AWS Backup → Create backup plan → "Daily-35day-Retention"**. Asígnale el EC2 (`canal-prod`) y la base
  (`canal-db`). Opcional pero recomendado: *Copy to destination* en otra región (por ejemplo, us-west-2).

**Registro de la cuenta:** CloudTrail → *Create trail* `canal-trail` (todas las regiones). Así queda registro de
quién cambia qué en AWS.

---

## 10. Actualizar el canal

```bash
cd /opt/canal
git pull
canal up -d --build
canal logs --tail 50 backend
```

Las migraciones nuevas se aplican solas al arrancar el backend. Antes de una actualización grande, saca un
*snapshot* manual de RDS (RDS → `canal-db` → *Actions → Take snapshot*).

**Mantenimiento mensual del servidor:**

```bash
apt update && apt upgrade -y
reboot        # en horario de poco uso; los contenedores vuelven solos (restart: unless-stopped)
```

---

## 11. Problemas frecuentes

| Síntoma | Causa probable |
|---|---|
| El backend no arranca: `self-signed certificate` o `ENOTFOUND` | Falta `certs/rds-bundle.pem`, o `DB_HOST` está mal escrito |
| El backend no arranca: `timeout` al conectar a la base | El Security Group `canal-db` no permite el 5432 desde `canal-web` |
| Error al subir archivos: `AccessDenied` | El rol `canal-ec2` no está asociado al EC2, o el nombre del bucket no coincide con la política |
| Caddy no obtiene el certificado | El registro A todavía no apunta a la Elastic IP, o el puerto 80 está cerrado |
| Todos los usuarios quedan bloqueados por "demasiados intentos" | `TRUST_PROXY` no es 2 |
| Los correos no salen | Revisa `/admin/mail`; usa el puerto 465 o el 587, nunca el 25 |

---

## Costo aproximado al mes (us-east-1)

| Servicio | US$ |
|---|---|
| EC2 t4g.small + 30 GB gp3 | ≈ 15 |
| RDS db.t4g.micro + 20 GB + respaldos | ≈ 15–18 |
| IPv4 pública (Elastic IP) | ≈ 3,6 |
| S3, GuardDuty y CloudWatch | ≈ 3–8 |
| AWS Backup | ≈ 2–4 |
| **Total** | **≈ 40–50** |

## Archivos del proyecto que usa esta guía

- `docker-compose.prod.yml`: Caddy, frontend y backend.
- `docker-compose.aws.yml`: apaga el PostgreSQL local y monta `certs/` para RDS.
- `Caddyfile`: HTTPS con Let's Encrypt (`CADDY_TLS=dominio`).
