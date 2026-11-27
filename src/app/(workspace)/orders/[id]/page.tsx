import { ProductionDetail } from "@/modules/production/detail";
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) { return <ProductionDetail kind="orders" id={(await params).id}/>; }
