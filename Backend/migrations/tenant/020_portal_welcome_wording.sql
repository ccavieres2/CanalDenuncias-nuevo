-- Texto de bienvenida del portal más formal. Solo cambia a las empresas que mantienen el texto original:
-- si la empresa ya lo personalizó, se respeta.
UPDATE settings
SET value = jsonb_set(
  value,
  '{welcome}',
  to_jsonb('Este canal te permite informar de manera segura y confidencial hechos que puedan infringir la ley o nuestras normas internas. Cada denuncia es revisada por personas designadas y quien denuncia está protegido contra cualquier represalia.'::text)
)
WHERE key = 'portal'
  AND value->>'welcome' = 'Este canal te permite informar de manera segura y confidencial hechos que puedan infringir la ley o nuestras normas internas. Tu denuncia será revisada por personas designadas y no sufrirás represalias por realizarla de buena fe.';
