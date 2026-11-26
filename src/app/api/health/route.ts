// NFR-09/15: public liveness only; no secrets or database status disclosed.
export function GET() { return Response.json({ status: "ok", application: "hpds-atlas", milestone: "M0" }); }
