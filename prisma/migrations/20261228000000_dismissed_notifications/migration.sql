-- Limpar notificações do sino (2026-12-28): chaves dispensadas
-- por conta/biblioteca. Aditiva, sem perda de dados.
ALTER TABLE "profiles" ADD COLUMN "dismissedNotificationKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
