import { ProductionDetail } from "@/modules/production/detail";
export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) { return <ProductionDetail kind="units" id={(await params).id}/>; }
