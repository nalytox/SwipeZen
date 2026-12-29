-- Un token repetido haría fallar el índice. De cada grupo queda una sola fila, y si alguna sigue
-- vigente es esa: el enlace que ya se mandó por correo no deja de servir. Prisma guarda UTC sin zona.
DELETE FROM "password_reset_tokens" WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", ROW_NUMBER() OVER (
      PARTITION BY "token_hash"
      ORDER BY ("used_at" IS NULL AND "expires_at" > (now() AT TIME ZONE 'UTC')) DESC, "created_at" DESC, "id"
    ) AS "position"
    FROM "password_reset_tokens"
  ) AS "ranked"
  WHERE "position" > 1
);

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");
