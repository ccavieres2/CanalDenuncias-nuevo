# Canal de Denuncias en AWS con CloudFront (baja latencia desde Chile)

Esta guía **parte de [despliegue-aws-ec2.md](despliegue-aws-ec2.md)** (VPC, EC2, RDS, S3 y respaldos) y le agrega
**Amazon CloudFront** delante del servidor:

```
Usuarios (Chile) ─► CloudFront, punto en Santiago (TLS, HTTP/3, WAF, anti-DDoS)
                        │  red interna de AWS
                        ▼
                 EC2 us-east-1: Caddy (solo acepta a CloudFront) → nginx → backend ─► RDS / S3
```

**Por qué es más rápido:**
- La conexión segura se abre en Santiago, a pocos milisegundos del usuario, y no en Virginia.
- La pantalla (JS, CSS y fuentes) queda guardada en Santiago y llega al instante.
- Las peticiones a la API viajan por la red interna de AWS sobre conexiones ya abiertas, en vez de por internet.

**Por qué es más seguro:**
- WAF (reglas contra ataques comunes y límite de peticiones por IP).
- AWS Shield Standard contra ataques de saturación.
- El servidor no acepta conexiones que no vengan de CloudFront.

**Las denuncias no se guardan en CloudFront:** todo `/api/*` pasa sin caché.

Costo adicional aproximado: **US$ 10–15 al mes**. Lo principal es el WAF; CloudFront incluye 1 TB y 10 millones de
peticiones gratis al mes.

> Los ejemplos usan `demo.2sier.com` como dirección del canal y `origin.demo.2sier.com` como nombre del servidor de
> origen. Cámbialos por los tuyos.

---

## 1. Haz primero la guía base, con estos cambios

Sigue [despliegue-aws-ec2.md](despliegue-aws-ec2.md) **hasta el paso 6 inclusive**, pero con estos cambios:

**Security Group `canal-web`** (paso 1):

| Entrada | Puerto | Origen | Para qué |
|---|---|---|---|
| HTTP | 80 | `0.0.0.0/0` | Solo el certificado de Let's Encrypt y la redirección a HTTPS |
| HTTPS | 443 | **Prefix list `com.amazonaws.global.cloudfront.origin-facing`** | Solo CloudFront puede llegar al canal |

En el campo *Source* escribe `pl-` y elige la lista de CloudFront. Si AWS avisa que se supera el máximo de reglas,
deja en ese Security Group **solo** estas dos reglas.

**`.env`** (paso 6): cambia o agrega estas líneas:

```bash
# Nombre del servidor de origen (CloudFront se conecta a él). El público usa APP_URL.
DOMAIN=origin.demo.2sier.com
APP_URL=https://demo.2sier.com
CORS_ORIGIN=https://demo.2sier.com
# Tres proxies delante del backend: CloudFront, Caddy y nginx.
TRUST_PROXY=3
# Cabecera secreta que CloudFront envía al servidor. Genérala con: openssl rand -hex 32
ORIGIN_SECRET=pega-aquí-el-valor
```

`CADDY_TLS` no se usa con CloudFront: el origen siempre obtiene un certificado de Let's Encrypt para `DOMAIN`.

---

## 2. DNS del origen y arranque del servidor

1. cPanel → *Zone Editor*: registro **A** `origin.demo.2sier.com` → la **Elastic IP** del EC2.
2. Levanta el canal **con los tres archivos**:

```bash
cd /opt/canal
echo 'alias canal="docker compose -f /opt/canal/docker-compose.prod.yml -f /opt/canal/docker-compose.aws.yml -f /opt/canal/docker-compose.cloudfront.yml"' >> ~/.bashrc
source ~/.bashrc
canal up -d --build
canal logs -f caddy        # debe decir "certificate obtained successfully" para origin.demo.2sier.com
```

3. Comprueba que el origen **rechaza** a quien no viene de CloudFront. Desde tu computador:

```bash
curl -sk -o /dev/null -w "%{http_code}\n" https://origin.demo.2sier.com   # debe dar timeout (Security Group)
```

---

## 3. Certificado para CloudFront (ACM)

CloudFront necesita su propio certificado para `demo.2sier.com`, **en us-east-1** (es obligatorio).

1. **Certificate Manager (región us-east-1) → Request → Public certificate**.
2. Domain name: `demo.2sier.com`. Validation: **DNS validation**.
3. ACM muestra un registro **CNAME** (nombre y valor). Créalo en cPanel → *Zone Editor*. En el nombre, cPanel suele
   agregar el dominio solo, así que pega solo la parte inicial si hace falta.
4. Espera el estado **Issued** (de 5 a 30 minutos). El certificado se renueva solo mientras el CNAME exista.

---

## 4. Crear la distribución de CloudFront

**CloudFront → Create distribution**. Si la consola ofrece un plan de precio fijo (*Free / Pro*), elige
**pay-as-you-go**, que permite configurar todo lo que sigue.

### Origen

| Campo | Valor |
|---|---|
| Origin domain | `origin.demo.2sier.com` (escríbelo; no elijas un recurso de la lista) |
| Protocol | **HTTPS only**, puerto 443, versión mínima **TLSv1.2** |
| Add custom header | Nombre `X-Origin-Verify`, valor = el **mismo** `ORIGIN_SECRET` del `.env` |
| Origin Shield | **No** (no ayuda con la API sin caché y suma un salto) |
| Response timeout | **60** segundos (subida de evidencias con conexiones lentas) |
| Keep-alive timeout | **60** segundos (reutiliza conexiones hacia Virginia: menos latencia) |

### Comportamiento por defecto (`*`, la pantalla del canal)

| Campo | Valor |
|---|---|
| Viewer protocol policy | **Redirect HTTP to HTTPS** |
| Allowed HTTP methods | GET, HEAD |
| Compress objects automatically | **Yes** |
| Cache policy | **CachingOptimized** |
| Origin request policy | (ninguna) |
| Response headers policy | (ninguna: las cabeceras de seguridad las pone nginx) |

### Configuración general

| Campo | Valor |
|---|---|
| Price class | **Use all edge locations (best performance)**. Las otras opciones **excluyen Sudamérica**: con ellas, los usuarios de Chile no pasan por Santiago |
| Alternate domain name (CNAME) | `demo.2sier.com` |
| Custom SSL certificate | el del paso 3 |
| Supported HTTP versions | **HTTP/2 y HTTP/3** |
| IPv6 | On |
| Default root object | (vacío) |
| Standard logging | **Off**. Los registros guardarían la IP de quienes visitan el portal; el canal no registra accesos del denunciante |
| Web Application Firewall (WAF) | **Enable security protections** (ver paso 6) |

Crea la distribución y espera a que su estado pase de *Deploying* a la fecha de modificación (unos 5 minutos).

### Comportamiento de la API (`/api/*`)

Distribución → **Behaviors → Create behavior**:

| Campo | Valor |
|---|---|
| Path pattern | `/api/*` |
| Origin | `origin.demo.2sier.com` |
| Viewer protocol policy | **HTTPS only** |
| Allowed HTTP methods | **GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE** |
| Compress objects automatically | Yes |
| Cache policy | **CachingDisabled** (ninguna respuesta de la API se guarda) |
| Origin request policy | **AllViewerExceptHostHeader**: pasan las cookies de sesión, la cabecera `Origin` (CSRF) y los parámetros |
| Response headers policy | (ninguna) |

Verifica en *Behaviors* que `/api/*` quede **arriba** de `Default (*)`, con precedencia 0.

---

## 5. Apuntar el dominio a CloudFront

1. Copia el nombre de la distribución (algo como `d1abcd2efgh3.cloudfront.net`).
2. cPanel → *Zone Editor*: borra el registro **A** de `demo.2sier.com` (si existía) y crea un **CNAME**
   `demo.2sier.com` → `d1abcd2efgh3.cloudfront.net`.
3. Cuando `nslookup demo.2sier.com` responda direcciones de CloudFront, abre `https://demo.2sier.com`.

---

## 6. WAF (firewall)

Si en el paso 4 activaste *security protections*, la distribución ya tiene un *Web ACL* con las reglas básicas de AWS.
Revísalo en **WAF & Shield → Web ACLs** (región *Global (CloudFront)*) y deja estas reglas:

| Regla | Acción | Nota |
|---|---|---|
| `AWSManagedRulesAmazonIpReputationList` | Block | IPs conocidas por ataques y bots |
| `AWSManagedRulesCommonRuleSet` | Block | Inyecciones y ataques comunes. **Excepción:** pon la subregla `SizeRestrictions_BODY` en **Count**, o el WAF bloqueará la subida de evidencias (hasta 10 MB) y el logo de la marca |
| `AWSManagedRulesKnownBadInputsRuleSet` | Block | |
| Regla de límite (*rate-based*) | Block | **1 000 peticiones en 5 minutos por IP**. Frena abusos sin afectar a una oficina que comparte una IP |

No actives el registro completo del WAF (*logging*): guardaría la IP de los denunciantes. Las muestras que se ven en
la consola duran pocas horas y bastan para revisar bloqueos.

---

## 7. Comprobaciones

```bash
# Respuesta desde CloudFront: debe mostrar "via: ... cloudfront" y "x-amz-cf-pop: SCL..." (Santiago)
curl -sI https://demo.2sier.com | grep -iE "x-cache|x-amz-cf-pop|via|strict-transport"
# La API nunca se guarda en caché: x-cache debe decir "Miss from cloudfront" en cada llamada
curl -sI https://demo.2sier.com/api/health | grep -i x-cache
```

Desde Chile, `x-amz-cf-pop` debe empezar con **SCL** (Santiago). Si sale **GRU** (São Paulo) o un aeropuerto de
Estados Unidos, revisa la *Price class* (paso 4).

En el navegador:

- Entra a `/admin/login`, inicia sesión y guarda algún cambio. Si responde **"Solicitud rechazada: origen no
  permitido"**, `APP_URL` o `CORS_ORIGIN` no coinciden exactamente con `https://demo.2sier.com`.
- En una **empresa de prueba**, haz varios intentos de login fallidos. El bloqueo debe afectar solo a tu IP: entra
  desde el celular con datos móviles y verifica que allí no estás bloqueado. Si todos quedan bloqueados, revisa que
  `TRUST_PROXY=3`.
- Sube una evidencia de 8–10 MB. Si falla con 403, revisa la excepción `SizeRestrictions_BODY` del WAF.

---

## 8. Actualizar el canal

Es igual que en la guía base (`git pull` y `canal up -d --build`). **No hace falta invalidar la caché de CloudFront:**

- los archivos de `/assets/` llevan un hash en el nombre, así que cada versión usa nombres nuevos;
- `index.html` se sirve con `no-store`, así que los usuarios toman la versión nueva al recargar.

Si algún día cambias un archivo sin hash (por ejemplo, el favicon): CloudFront → *Invalidations → Create* → `/*`.

---

## 9. Cambiar `ORIGIN_SECRET` (cada 6–12 meses o si se filtra)

1. Genera uno nuevo (`openssl rand -hex 32`).
2. En CloudFront → *Origins → Edit*, cambia el valor de `X-Origin-Verify` y espera a que termine el despliegue.
3. En el servidor, cambia `ORIGIN_SECRET` en el `.env` y ejecuta `canal up -d caddy`.

Entre los pasos 2 y 3 el canal responde 403 por uno o dos minutos. Hazlo en horario de poco uso.

---

## Problemas frecuentes

| Síntoma | Causa probable |
|---|---|
| `502 Bad Gateway` desde CloudFront | Caddy no tiene certificado para `origin.demo.2sier.com` (revisa `canal logs caddy`), o el Security Group no admite la lista de CloudFront en el 443 |
| `403` en todas las páginas | El `X-Origin-Verify` de CloudFront no coincide con `ORIGIN_SECRET` |
| `403` solo al subir archivos | Regla `SizeRestrictions_BODY` del WAF (paso 6) |
| No se puede iniciar sesión (la cookie no queda) | El comportamiento `/api/*` no usa **AllViewerExceptHostHeader** |
| "Solicitud rechazada: origen no permitido" | `APP_URL` / `CORS_ORIGIN` distintos de la dirección pública |
| Todos bloqueados por "demasiados intentos" | `TRUST_PROXY` no es 3 |
| Lento desde Chile y `x-amz-cf-pop` no es SCL | *Price class* distinta de "all edge locations" |

## Archivos del proyecto que usa esta guía

- `docker-compose.prod.yml` y `docker-compose.aws.yml`: los mismos de la guía base.
- `docker-compose.cloudfront.yml`: cambia Caddy a `Caddyfile.cloudfront` y le pasa `ORIGIN_SECRET`.
- `Caddyfile.cloudfront`: solo atiende peticiones con la cabecera secreta y toma la IP del visitante que informa
  CloudFront (el Security Group garantiza que solo CloudFront llega al 443).
