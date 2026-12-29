import { GoogleGenAI } from '@google/genai';
import { requireUser, fail } from '../../../lib/server';
export const maxDuration = 300;
const STYLE = 'warm, unhurried public radio news anchor';

export async function POST(req) {
  try {
    await requireUser(req);
    const { segments, duo } = await req.json();
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const res = await ai.interactions.create({
      model: 'gemini-3.8-flash-tts',
      input: [{ type: 'user_input', content: segments.map(s => ({ type: 'text', text: s.text,
        annotations: [{ type: 'speech_metadata', style: STYLE, ...(duo && { speaker: s.speaker }) }] })) }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: duo
        ? { mode: 'conversational', speakers: [{ speaker: 'Maya', voice: 'Kore' }, { speaker: 'Theo', voice: 'Charon' }] }
        : [{ voice: 'Kore' }] } });
    const audio = res.output_audio || res.steps?.flatMap(s => s.content || []).find(c => c.type === 'audio');
    if (!audio?.data) throw new Error('No audio came back. Try again.');
    return new Response(Buffer.from(audio.data, 'base64'), { headers: { 'content-type': 'audio/wav' } });
  } catch (e) { return fail(e); }
}
