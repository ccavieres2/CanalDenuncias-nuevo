import { useEffect, useRef } from "react";
import { Icon } from "../../components/ui";
import { usePortal } from "../../lib/portal";
import { formatMonths } from "../../lib/ui-helpers";

/**
 * Aviso de privacidad del canal (deber de información). Va en la portada, antes de que la persona entregue datos; el
 * formulario lo enlaza al pedir su aceptación (#privacidad).
 */
export function PrivacyNotice() {
  const { data } = usePortal();
  const ref = useRef<HTMLDetailsElement>(null);
  // Si llega desde el enlace del formulario (#privacidad), se muestra abierto.
  useEffect(() => {
    if (window.location.hash === "#privacidad" && ref.current) {
      ref.current.open = true;
      ref.current.scrollIntoView();
    }
  }, []);
  return (
    <details
      ref={ref}
      id="privacidad"
      className="group scroll-mt-6 rounded-2xl border border-line bg-white shadow-card"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <span className="flex items-center gap-3 text-sm font-semibold text-gray-900">
          <Icon name="lock" className="size-4 text-highlight-text" />
          Aviso de privacidad
        </span>
        <Icon
          name="chevron"
          className="size-3.5 rotate-90 text-gray-400 transition group-open:-rotate-90"
        />
      </summary>
      {/* Deber de información de la Ley 19.628 (modificada por la Ley 21.719): responsable, encargado,
        finalidad, base legal, datos, destinatarios, conservación y derechos. */}
      <div className="space-y-2.5 border-t border-line-soft px-5 py-5 sm:px-8 text-justify text-sm leading-relaxed text-gray-600 hyphens-auto">
        <p>
          Tus datos se tratan conforme a la Ley 19.628 sobre protección de la
          vida privada, modificada por la Ley 21.719.
        </p>
        <p>
          <strong className="text-gray-800">Responsable:</strong>{" "}
          {data.legalName ?? data.company}
          {data.taxId ? `, RUT ${data.taxId}` : ""}
          {data.portal.contactEmail
            ? `. Contacto: ${data.portal.contactEmail}`
            : ""}
          .
        </p>
        <p>
          <strong className="text-gray-800">Encargado:</strong> BeeHives,
          proveedor de la plataforma, trata los datos solo por cuenta y según
          las instrucciones del responsable. La información se almacena cifrada
          en servidores de Amazon Web Services, que pueden estar ubicados fuera
          de Chile.
        </p>
        <p>
          <strong className="text-gray-800">Finalidad:</strong> recibir,
          investigar y resolver tu denuncia, y cumplir las obligaciones legales
          de la empresa, entre otras la Ley 21.643 «Ley Karin» y la Ley 20.393.
        </p>
        <p>
          <strong className="text-gray-800">Base legal:</strong> el cumplimiento
          de obligaciones legales del responsable (Código del Trabajo y Ley
          20.393) y su interés legítimo en prevenir y sancionar infracciones.
        </p>
        <p>
          <strong className="text-gray-800">Datos que se tratan:</strong> los
          que entregues: tu identificación y contacto (si te identificas), el
          relato, las personas involucradas y los archivos adjuntos. La denuncia
          puede contener datos sensibles, como información de salud o de la vida
          sexual; se tratan con reserva reforzada y solo en la medida necesaria.
          Incluye únicamente lo necesario para describir los hechos.
        </p>
        <p>
          <strong className="text-gray-800">Quién accede:</strong> solo las
          personas designadas para gestionar el canal. En denuncias de Ley
          Karin, los antecedentes se comunican a la Dirección del Trabajo, al
          organismo administrador del seguro laboral (mutual) y, si corresponde,
          a la empresa principal o usuaria. También pueden entregarse al
          Ministerio Público, a los tribunales u otras autoridades cuando la ley
          lo exija.
        </p>
        <p>
          <strong className="text-gray-800">Conservación:</strong>{" "}
          {formatMonths(data.retentionMonths)} desde el cierre del caso. Luego
          la denuncia se anonimiza: se eliminan el relato, los datos personales,
          los mensajes y los archivos, y solo queda un registro estadístico.
        </p>
        <p>
          <strong className="text-gray-800">Tus derechos:</strong> acceso,
          rectificación, cancelación, oposición y bloqueo, que puedes ejercer
          escribiendo por el buzón de tu denuncia
          {data.portal.contactEmail ? ` o a ${data.portal.contactEmail}` : ""}.
          Pueden limitarse cuando su ejercicio afecte la investigación, los
          derechos de otras personas o una obligación legal. Las personas
          mencionadas en la denuncia tienen los mismos derechos, que se atienden
          sin revelar la identidad de quien denuncia. Desde la vigencia de la
          Ley 21.719 tendrás además derecho a la portabilidad y a reclamar ante
          la Agencia de Protección de Datos Personales.
        </p>
        <p>No registramos tu dirección IP ni datos de tu dispositivo.</p>
      </div>
    </details>
  );
}
