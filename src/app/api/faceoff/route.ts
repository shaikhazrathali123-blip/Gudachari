import { answerLie, answerSchema } from '@/server/faceoff';

export async function POST(request: Request): Promise<Response> {
  const body = answerSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Invalid answer' }, { status: 400 });
  const faceoff = answerLie(body.data);
  if (!faceoff) return Response.json({ error: 'Unknown step' }, { status: 404 });
  return Response.json({ faceoff });
}
