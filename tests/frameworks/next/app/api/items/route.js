// Server only: must never appear in the client report.
export async function GET() {
  return Response.json(Iterator.from([1, 2]).toArray());
}
