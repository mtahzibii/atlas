import { SerialHistory } from "@/modules/assembly/serial-history";
export default async function Page({ searchParams }: { searchParams: Promise<{ serial?: string }> }) {
  const query = await searchParams;
  return <SerialHistory initialSerial={typeof query.serial === "string" ? query.serial : ""}/>;
}
