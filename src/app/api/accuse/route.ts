import { accusationSchema, doubt, judge } from '@/server/accuse';
import { confront } from '@/server/faceoff';

export async function POST(request: Request): Promise<Response> {
  const body = accusationSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Invalid accusation' }, { status: 400 });
  const { mission, suspect, flags, final } = body.data;
  // The right name is only the beginning in some missions.
  const faceoff = confront(mission, suspect, flags);
  if (faceoff) return Response.json({ faceoff });
  const asked = final ? null : doubt(mission, suspect);
  if (asked) return Response.json({ doubt: asked });
  const outcome = judge(body.data);
  if (!outcome) return Response.json({ error: 'Unknown mission' }, { status: 404 });
  return Response.json(outcome);
}
