BEGIN;
-- AlterTable
ALTER TABLE "WorkflowFile" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "size" SET DATA TYPE DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "originStepId" TEXT,
    "originAttempt" INTEGER,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" DOUBLE PRECISION NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageArea" TEXT NOT NULL,
    "legacyFileId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentLink" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "productModelId" TEXT,
    "unitId" TEXT,
    "stepId" TEXT,
    "stepKey" TEXT,
    "attempt" INTEGER,
    "sourceLinkId" TEXT,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentLinkRemoval" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentLinkRemoval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentSubmission" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "links" JSONB NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_legacyFileId_key" ON "DocumentVersion"("legacyFileId");

-- CreateIndex
CREATE INDEX "DocumentVersion_createdAt_idx" ON "DocumentVersion"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_documentId_version_key" ON "DocumentVersion"("documentId", "version");

-- CreateIndex
CREATE INDEX "DocumentLink_stepId_attempt_idx" ON "DocumentLink"("stepId", "attempt");

-- CreateIndex
CREATE INDEX "DocumentLink_unitId_idx" ON "DocumentLink"("unitId");

-- CreateIndex
CREATE INDEX "DocumentLink_productModelId_stepKey_idx" ON "DocumentLink"("productModelId", "stepKey");

-- CreateIndex
CREATE INDEX "DocumentLink_versionId_idx" ON "DocumentLink"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentLinkRemoval_linkId_key" ON "DocumentLinkRemoval"("linkId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSubmission_stepId_attempt_key" ON "DocumentSubmission"("stepId", "attempt");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_originStepId_fkey" FOREIGN KEY ("originStepId") REFERENCES "WorkflowStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_legacyFileId_fkey" FOREIGN KEY ("legacyFileId") REFERENCES "WorkflowFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_productModelId_fkey" FOREIGN KEY ("productModelId") REFERENCES "ProductModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "WorkflowStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_sourceLinkId_fkey" FOREIGN KEY ("sourceLinkId") REFERENCES "DocumentLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLinkRemoval" ADD CONSTRAINT "DocumentLinkRemoval_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "DocumentLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLinkRemoval" ADD CONSTRAINT "DocumentLinkRemoval_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSubmission" ADD CONSTRAINT "DocumentSubmission_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "WorkflowStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSubmission" ADD CONSTRAINT "DocumentSubmission_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Document" ADD CONSTRAINT "Document_origin" CHECK (("originStepId" IS NULL AND "originAttempt" IS NULL) OR ("originStepId" IS NOT NULL AND "originAttempt">0));
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_shape" CHECK (version>0 AND size>0 AND size=trunc(size) AND size<=9007199254740991 AND sha256 ~ '^[a-f0-9]{64}$' AND length(reason)>=3 AND "storageArea" IN ('WORKFLOW','DOCUMENT') AND (("storageArea"='WORKFLOW')=("legacyFileId" IS NOT NULL)));
ALTER TABLE "DocumentLink" ADD CONSTRAINT "DocumentLink_target" CHECK (length(reason)>=3 AND ((target='MODEL' AND "productModelId" IS NOT NULL AND "stepKey" IS NOT NULL AND "unitId" IS NULL AND "stepId" IS NULL AND attempt IS NULL AND purpose='GUIDE') OR (target='UNIT' AND "unitId" IS NOT NULL AND "productModelId" IS NULL AND "stepId" IS NULL AND "stepKey" IS NULL AND attempt IS NULL AND purpose='GUIDE') OR (target='STEP' AND "stepId" IS NOT NULL AND attempt>=0 AND "unitId" IS NULL AND "productModelId" IS NULL AND "stepKey" IS NULL AND purpose IN ('GUIDE','EVIDENCE'))));
ALTER TABLE "DocumentLinkRemoval" ADD CONSTRAINT "DocumentLinkRemoval_reason" CHECK (length(reason)>=3);
ALTER TABLE "DocumentSubmission" ADD CONSTRAINT "DocumentSubmission_shape" CHECK (attempt>0 AND jsonb_typeof(links)='array' AND sha256 ~ '^[a-f0-9]{64}$');
-- Preserve every M6 file, actor, date, attempt and physical storage location. No byte copies.
INSERT INTO "Document" (id,title,"originStepId","originAttempt","createdById","createdAt") SELECT id,title,"stepId",attempt,"createdById","createdAt" FROM "WorkflowFile";
INSERT INTO "DocumentVersion" (id,"documentId",version,title,description,reason,name,size,"mimeType",sha256,"storageArea","legacyFileId","createdById","createdAt") SELECT id,id,1,title,description,'حفظ سند مرحله پیش از M8',name,size,"mimeType",sha256,'WORKFLOW',id,"createdById","createdAt" FROM "WorkflowFile";
INSERT INTO "DocumentLink" (id,"versionId",target,purpose,"stepId",attempt,reason,"createdById","createdAt") SELECT gen_random_uuid()::text,id,'STEP','EVIDENCE',"stepId",attempt,'حفظ اتصال سند مرحله پیش از M8',"createdById","createdAt" FROM "WorkflowFile";
CREATE FUNCTION atlas_document_step_mutable(stage_id text, stage_attempt integer) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM "WorkflowStep" s JOIN "WorkflowRun" r ON r.id=s."runId" JOIN "ProductionUnit" u ON u.id=r."unitId" WHERE s.id=stage_id AND s.attempt=stage_attempt AND ((s.status='NOT_STARTED' AND stage_attempt=0) OR (s.status='IN_PROGRESS' AND stage_attempt>0)) AND u.status NOT IN ('PAUSED','CANCELLED','WAREHOUSE','DELIVERED') AND NOT EXISTS(SELECT 1 FROM "WorkflowRun" newer WHERE newer."unitId"=r."unitId" AND newer.cycle>r.cycle)) $$;
CREATE FUNCTION atlas_guard_document_link() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE doc "Document"%ROWTYPE; ver "DocumentVersion"%ROWTYPE; stage "WorkflowStep"%ROWTYPE; item "DocumentLink"%ROWTYPE; BEGIN
 IF TG_TABLE_NAME='DocumentLinkRemoval' THEN SELECT * INTO item FROM "DocumentLink" WHERE id=NEW."linkId"; IF item.target='STEP' AND NOT atlas_document_step_mutable(item."stepId",item.attempt) THEN RAISE EXCEPTION 'Historical or submitted document links are immutable'; END IF; RETURN NEW; END IF;
 IF NEW.target='STEP' THEN
  IF NOT atlas_document_step_mutable(NEW."stepId",NEW.attempt) THEN RAISE EXCEPTION 'Historical or submitted document links are immutable'; END IF;
  SELECT * INTO stage FROM "WorkflowStep" WHERE id=NEW."stepId";
  IF NEW.attempt>0 AND stage."performedById" IS DISTINCT FROM NEW."createdById" THEN RAISE EXCEPTION 'Only current performer can attach stage documents'; END IF;
  IF NEW.purpose='EVIDENCE' THEN SELECT * INTO ver FROM "DocumentVersion" WHERE id=NEW."versionId"; SELECT * INTO doc FROM "Document" WHERE id=ver."documentId";
   IF NEW.attempt<1 OR doc."originStepId" IS DISTINCT FROM NEW."stepId" OR doc."originAttempt" IS DISTINCT FROM NEW.attempt OR ver."createdById" IS DISTINCT FROM stage."performedById" THEN RAISE EXCEPTION 'Shared guides cannot substitute execution evidence'; END IF;
  END IF;
 END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER "DocumentLink_guard" BEFORE INSERT ON "DocumentLink" FOR EACH ROW EXECUTE FUNCTION atlas_guard_document_link();
CREATE TRIGGER "DocumentLinkRemoval_guard" BEFORE INSERT ON "DocumentLinkRemoval" FOR EACH ROW EXECUTE FUNCTION atlas_guard_document_link();
CREATE FUNCTION atlas_guard_document_submission() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "WorkflowStep" WHERE id=NEW."stepId" AND attempt=NEW.attempt AND status='PENDING_APPROVAL' AND "performedById"=NEW."createdById") THEN RAISE EXCEPTION 'Document snapshot requires the current submitted attempt'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER "DocumentSubmission_guard" BEFORE INSERT ON "DocumentSubmission" FOR EACH ROW EXECUTE FUNCTION atlas_guard_document_submission();
UPDATE "Role" SET permissions=array_append(permissions,'documents.manage'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER') AND NOT ('documents.manage'=ANY(permissions));

CREATE TRIGGER "Document_audit" AFTER INSERT OR UPDATE OR DELETE ON "Document" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "Document_immutable" BEFORE UPDATE OR DELETE ON "Document" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "Document_no_truncate" BEFORE TRUNCATE ON "Document" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentVersion_audit" AFTER INSERT OR UPDATE OR DELETE ON "DocumentVersion" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "DocumentVersion_immutable" BEFORE UPDATE OR DELETE ON "DocumentVersion" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentVersion_no_truncate" BEFORE TRUNCATE ON "DocumentVersion" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentLink_audit" AFTER INSERT OR UPDATE OR DELETE ON "DocumentLink" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "DocumentLink_immutable" BEFORE UPDATE OR DELETE ON "DocumentLink" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentLink_no_truncate" BEFORE TRUNCATE ON "DocumentLink" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentLinkRemoval_audit" AFTER INSERT OR UPDATE OR DELETE ON "DocumentLinkRemoval" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "DocumentLinkRemoval_immutable" BEFORE UPDATE OR DELETE ON "DocumentLinkRemoval" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentLinkRemoval_no_truncate" BEFORE TRUNCATE ON "DocumentLinkRemoval" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentSubmission_audit" AFTER INSERT OR UPDATE OR DELETE ON "DocumentSubmission" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "DocumentSubmission_immutable" BEFORE UPDATE OR DELETE ON "DocumentSubmission" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "DocumentSubmission_no_truncate" BEFORE TRUNCATE ON "DocumentSubmission" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
-- SRCH-01/04: no optional PostgreSQL extensions are needed for normalized lookup.
CREATE FUNCTION atlas_search_text(value text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT lower(trim(regexp_replace(regexp_replace(translate(normalize(coalesce(value,''),NFKC),'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك','01234567890123456789یک'),U&'[\064B-\065F\0670\200C\200D]','','g'),'\s+',' ','g')))
$$;
CREATE FUNCTION atlas_one_edit(a text,b text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
 DECLARE la integer:=length(a); lb integer:=length(b); i integer:=1; j integer:=1; edits integer:=0;
 BEGIN IF abs(la-lb)>1 THEN RETURN false; END IF;
 WHILE i<=la AND j<=lb LOOP
  IF substr(a,i,1)=substr(b,j,1) THEN i:=i+1; j:=j+1;
  ELSE edits:=edits+1; IF edits>1 THEN RETURN false; END IF; IF la>=lb THEN i:=i+1; END IF; IF lb>=la THEN j:=j+1; END IF; END IF;
 END LOOP;
 RETURN edits+(CASE WHEN i<=la OR j<=lb THEN 1 ELSE 0 END)<=1; END;
$$;
CREATE FUNCTION atlas_search_match(value text,query text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
 DECLARE hay text:=atlas_search_text(value); needle text:=atlas_search_text(query); token text;
 BEGIN
 IF needle='' THEN RETURN false; END IF;
 IF strpos(hay,needle)>0 THEN RETURN true; END IF;
 IF length(needle)<4 OR length(needle)>64 THEN RETURN false; END IF;
 FOREACH token IN ARRAY regexp_split_to_array(hay,'[[:space:]]+') LOOP IF abs(length(token)-length(needle))<=1 AND atlas_one_edit(token,needle) THEN RETURN true; END IF; END LOOP;
 RETURN false; END;
$$;
CREATE INDEX "ProductionUnit_createdById_startedAt_idx" ON "ProductionUnit" ("createdById","productionStartedAt");
CREATE INDEX "ProductionUnit_product_status_startedAt_idx" ON "ProductionUnit" ("productModelId",status,"productionStartedAt");
CREATE INDEX "WorkflowStep_performer_key_idx" ON "WorkflowStep" ("performedById",key);
CREATE INDEX "WorkflowStep_approver_key_idx" ON "WorkflowStep" ("approvedById",key);

COMMIT;
