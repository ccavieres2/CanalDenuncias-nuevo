import type { ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "../../components/ui";
import { usePortal } from "../../lib/portal";

/** Términos y condiciones de uso del canal: página pública, sin sesión, igual para todas las empresas. */
export function PortalTermsPage() {
  const { basePath, data } = usePortal();
  const company = data.legalName ?? data.company;
  const contact = data.portal.contactEmail;

  return (
    <article className="space-y-8">
      <div>
        <Link
          to={basePath}
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 transition hover:text-gray-800"
        >
          <Icon name="chevron" className="size-3.5 rotate-180" />
          Volver al canal
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-gray-900 sm:text-4xl">
          Términos y condiciones
        </h1>
        <p className="mt-2 text-sm text-gray-500">Canal de denuncias de {company} · Última actualización: diciembre de 2026</p>
      </div>

      <div className="space-y-7 rounded-2xl border border-line bg-white px-5 py-6 text-justify hyphens-auto text-[15px] leading-relaxed text-gray-600 shadow-card sm:px-8 sm:py-8">
        <Section title="1. Acerca de la plataforma">
          <p>
            Este canal de denuncias funciona sobre la plataforma tecnológica de <strong>BeeHives</strong> (en adelante, «la
            Plataforma»). <strong>{company}</strong> (en adelante, «la Empresa») es quien administra el canal, recibe las
            denuncias y decide sobre su investigación y resolución. BeeHives solo provee la tecnología y no participa en la
            gestión de las denuncias.
          </p>
        </Section>

        <Section title="2. Uso del canal">
          <p>
            El canal tiene como única finalidad que cualquier persona (en adelante, «el Denunciante») informe a la Empresa,
            de forma identificada o anónima, hechos que puedan constituir infracciones a la ley, al reglamento interno o al
            código de ética, para que sean investigados y resueltos por la Empresa.
          </p>
          <p>No está permitido usar el canal para:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Entregar información que se sabe falsa o con la intención de perjudicar a otra persona.</li>
            <li>Enviar contenido ofensivo, amenazas o archivos que puedan dañar los sistemas.</li>
            <li>Fines comerciales, publicitarios o ajenos a la denuncia de irregularidades.</li>
          </ul>
          <p>
            En las denuncias de Ley Karin (N° 21.643) la ley exige identificar a la persona afectada, por lo que no se
            admiten de forma anónima.
          </p>
        </Section>

        <Section title="3. Tratamiento de datos personales">
          <p>
            Los datos personales que entregues o que se generen con tu denuncia se tratan conforme a la legislación chilena
            de protección de datos personales (Ley 19.628, modificada por la Ley 21.719). La Empresa es la responsable del
            tratamiento; BeeHives actúa como encargada, por cuenta de la Empresa y siguiendo sus instrucciones. El
            tratamiento se rige por los siguientes principios:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong className="text-gray-800">Finalidad:</strong> los datos se usan exclusivamente para gestionar,
              investigar y resolver la denuncia, y para cumplir las obligaciones legales de la Empresa.
            </li>
            <li>
              <strong className="text-gray-800">Proporcionalidad:</strong> solo se solicitan los datos necesarios para esa
              finalidad.
            </li>
            <li>
              <strong className="text-gray-800">Seguridad:</strong> la información se protege con cifrado y medidas
              técnicas y organizativas contra accesos no autorizados, pérdida o divulgación indebida.
            </li>
            <li>
              <strong className="text-gray-800">Confidencialidad:</strong> solo acceden las personas designadas para
              gestionar el canal y, cuando la ley lo exige, las autoridades competentes.
            </li>
          </ul>
          <p>
            El canal no registra tu dirección IP, tu navegador ni tu dispositivo. El detalle del tratamiento, los plazos de
            conservación y cómo ejercer tus derechos están en el aviso de privacidad que se muestra antes de enviar la
            denuncia.
          </p>
        </Section>

        <Section title="4. Veracidad de la información">
          <p>
            El Denunciante declara que la información que entrega es veraz según su conocimiento y que, si incluye datos de
            terceros, lo hace solo en la medida necesaria para describir los hechos. Las personas que denuncian con
            información veraz están protegidas contra cualquier represalia.
          </p>
        </Section>

        <Section title="5. Confidencialidad">
          <p>
            Dado el carácter reservado de las denuncias, todas las personas que intervienen en su gestión están obligadas a
            mantener estricta confidencialidad sobre la identidad del Denunciante y sobre los antecedentes del caso.
          </p>
        </Section>

        <Section title="6. Responsabilidades">
          <p>
            Las decisiones sobre la investigación, las medidas y el cierre de cada denuncia son de exclusiva
            responsabilidad de la Empresa. BeeHives no responde por el contenido de las denuncias ni por los daños, directos
            o indirectos, que se deriven de la información entregada por el Denunciante o por la Empresa.
          </p>
          <p>
            BeeHives procura que la Plataforma esté disponible en todo momento, pero no garantiza un servicio
            ininterrumpido. Si el canal no estuviera disponible, puedes usar las otras vías de denuncia que se indican en la
            portada.
          </p>
        </Section>

        <Section title="7. Modificaciones y ley aplicable">
          <p>
            Estos términos pueden actualizarse; la versión vigente es siempre la publicada en esta página. Se rigen por las
            leyes de la República de Chile.
          </p>
        </Section>

        <Section title="8. Consultas">
          <p>
            Si tienes dudas sobre una denuncia, escribe por el buzón de tu denuncia
            {contact ? (
              <>
                {" "}
                o a <span className="font-medium break-all text-gray-800">{contact}</span>
              </>
            ) : null}
            .
          </p>
        </Section>
      </div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-gray-900 sm:text-lg">{title}</h2>
      {children}
    </section>
  );
}
