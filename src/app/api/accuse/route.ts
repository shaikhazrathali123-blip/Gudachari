import { accusationSchema, judge } from '@/server/accuse';

export async function POST(request: Request): Promise<Response> {
  const body = accusationSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Invalid accusation' }, { status: 400 });
  const outcome = judge(body.data);
  if (!outcome) return Response.json({ error: 'Unknown mission' }, { status: 404 });
  return Response.json(outcome);
}
