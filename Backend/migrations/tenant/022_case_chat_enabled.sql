-- Chat con el denunciante opcional: la empresa decide en Reglas de gestión para qué marcos legales lo habilita.
-- Cada denuncia guarda la opción vigente al crearse (como el flujo): cambiarla después no corta conversaciones en curso.
ALTER TABLE cases ADD COLUMN chat_enabled boolean NOT NULL DEFAULT true;
