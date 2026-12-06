import { redirect } from 'next/navigation'
export default async function Page({ params }: { params: Promise<{ machineId: string }> }) {
  redirect(`/machines/${(await params).machineId}/configure`)
}
