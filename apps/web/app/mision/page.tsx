import { PageHeader } from "@/components/page-header";
import { getMission } from "@/lib/mission";
import { MissionControl } from "./mission-control";

export const dynamic = "force-dynamic";

export default async function MisionPage() {
  const initial = await getMission().snapshot();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Control de misión"
        summary="Cada agente, cada número y la telemetría de la empresa, en directo cada 2 segundos."
        info={<>
          Todo sale de las tablas del sistema, sin estimar nada: la telemetría cuenta lo ocurrido minuto a minuto en la última hora y lo compara
          con la hora anterior (sube o baja); las lecturas clave comparan el último valor guardado con el anterior (Cerebro, plan del Director,
          prudencia, mesa de responsables); cada puesto del organigrama dice qué hizo y cuándo, a partir de sus ejecuciones, tareas, planes,
          votaciones y auditorías. La votación GO / NO-GO es la de los 7 responsables sobre el producto del Director. Las cuentas atrás salen
          de la última ejecución de cada trabajo programado y su frecuencia. «Este servidor» mide la base de datos, la carga y la memoria en
          cada envío. Varias pantallas abiertas comparten la misma lectura.
        </>}
      />
      <MissionControl initial={initial} />
    </div>
  );
}
