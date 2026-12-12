import { sandboxLaunchTexts } from "@/lib/learning";

/** Downloadable template of the launch results file (the SANDBOX launches as example rows). */
export async function GET() {
  const { launches } = await sandboxLaunchTexts();
  return new Response(launches, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="plantilla-lanzamientos.csv"' },
  });
}
