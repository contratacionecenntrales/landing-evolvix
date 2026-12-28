import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { accessConfig, safeNext } from "@/lib/session";
import { LoginForm } from "./form";

export default async function AccesoPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (!accessConfig(process.env).enabled) redirect("/jarvis");
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card>
        <CardHeader><CardTitle>Evolvix Commerce OS</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-ink-2">Introduce la contraseña de acceso. La sesión dura 12 horas.</p>
          <LoginForm next={safeNext(next)} />
        </CardContent>
      </Card>
    </div>
  );
}
