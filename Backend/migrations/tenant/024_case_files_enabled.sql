-- Archivos del denunciante opcionales: la empresa decide en Reglas de gestión para qué marcos legales puede adjuntar
-- evidencias. Cada denuncia guarda la opción vigente al crearse (como el chat y el flujo).
ALTER TABLE cases ADD COLUMN files_enabled boolean NOT NULL DEFAULT true;
