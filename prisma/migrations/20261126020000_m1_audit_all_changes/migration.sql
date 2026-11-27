-- AUD-01: capture every row mutation in addition to semantic service events.
-- Password hashes and bearer-token hashes are explicitly excluded.
CREATE FUNCTION atlas_capture_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_value JSONB;
  after_value JSONB;
  row_value JSONB;
  record_id TEXT;
  actor_id TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_value := to_jsonb(OLD) - 'passwordHash' - 'tokenHash'; END IF;
  IF TG_OP <> 'DELETE' THEN after_value := to_jsonb(NEW) - 'passwordHash' - 'tokenHash'; END IF;
  row_value := COALESCE(after_value, before_value);
  record_id := COALESCE(row_value->>'id', row_value->>'key', (row_value->>'userId') || ':' || (row_value->>'roleId'));
  actor_id := NULLIF(current_setting('atlas.actor_id', true), '');
  INSERT INTO "AuditEvent" ("id", "actorId", "action", "entity", "entityId", "before", "after")
  VALUES (gen_random_uuid()::text, actor_id, 'DATA_' || TG_OP, TG_TABLE_NAME, record_id, before_value, after_value);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "User_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "Role_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "Role" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "UserRole_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "UserRole" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "Session_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "Session" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "AuthThrottle_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "AuthThrottle" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "SystemSetting_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "SystemSetting" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
