import config from '@payload-config'
import { getPayload } from 'payload'

const GOOGLE_STT_KEY = process.env.GOOGLE_STT_KEY || ''
const GOOGLE_TTS_KEY = process.env.GOOGLE_TTS_KEY || ''

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  })
}

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  config: { maxRetries?: number; timeoutMs?: number } = {},
): Promise<Response> {
  const { maxRetries = 1, timeoutMs = 15000 } = config

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)

      const resp = await fetch(url, { ...options, signal: controller.signal })
      clearTimeout(timer)

      if (resp.ok) return resp

      if (resp.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
        continue
      }

      return resp
    } catch (err: any) {
      if (err.name === 'AbortError' && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
        continue
      }
      throw err
    }
  }

  throw new Error('Échec de la requête externe.')
}

async function googleSTT(audioBase64: string): Promise<string> {
  if (!GOOGLE_STT_KEY) {
    throw new Error('GOOGLE_STT_KEY manquante.')
  }

  const cleanBase64 = audioBase64.replace(/^data:audio\/[^;]+;base64,/, '')
  const models = ['latest_long', 'latest_short', 'default']

  for (const model of models) {
    try {
      const resp = await fetchWithRetry(
        `https://speech.googleapis.com/v1/speech:recognize?key=${GOOGLE_STT_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            config: {
              encoding: 'WEBM_OPUS',
              sampleRateHertz: 48000,
              audioChannelCount: 1,
              languageCode: 'fr-FR',
              alternativeLanguageCodes: ['en-US', 'ar-SA'],
              enableAutomaticPunctuation: true,
              model,
              useEnhanced: true,
            },
            audio: { content: cleanBase64 },
          }),
        },
        { maxRetries: 0, timeoutMs: 15000 },
      )

      if (!resp.ok) continue

      const data = await resp.json()
      const transcript = data.results
        ?.map((r: any) => r.alternatives?.[0]?.transcript || '')
        .join(' ')
        .trim()

      if (transcript) return transcript
    } catch {
      // on teste le modèle suivant
    }
  }

  throw new Error('Transcription impossible. Parlez plus fort ou plus longtemps.')
}

async function googleTTS(text: string): Promise<string> {
  if (!GOOGLE_TTS_KEY) {
    throw new Error('GOOGLE_TTS_KEY manquante.')
  }

  const resp = await fetchWithRetry(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${GOOGLE_TTS_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text: text.substring(0, 5000) },
        voice: {
          languageCode: 'fr-FR',
          name: 'fr-FR-Wavenet-D',
          ssmlGender: 'MALE',
        },
        audioConfig: {
          audioEncoding: 'MP3',
          speakingRate: 1.0,
          pitch: 0,
        },
      }),
    },
    { maxRetries: 1, timeoutMs: 15000 },
  )

  if (!resp.ok) {
    const errText = await resp.text()
    throw new Error(`Google TTS error: ${errText}`)
  }

  const data = await resp.json()

  if (!data.audioContent) {
    throw new Error('Pas de contenu audio généré.')
  }

  return data.audioContent
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { audioBase64, sttOnly, ttsText, sessionId, saveAsMessage } = body

    // 1) STT : audio -> texte
    if (sttOnly === true && audioBase64) {
      const userText = await googleSTT(audioBase64)

      return Response.json({ userText, source: 'voice' }, { status: 200, headers: corsHeaders })
    }

    // 2) TTS : texte -> audio
    if (ttsText && typeof ttsText === 'string') {
      const audioContent = await googleTTS(ttsText)

      return Response.json({ audioBase64: audioContent }, { status: 200, headers: corsHeaders })
    }

    // 3) Optionnel : STT + sauvegarde directe du message étudiant
    if (audioBase64 && sessionId && saveAsMessage === true) {
      const userText = await googleSTT(audioBase64)
      const payload = await getPayload({ config })

      const createdMessage = await payload.create({
        collection: 'messages',
        data: {
          session: sessionId,
          senderType: 'student',
          content: userText,
          createdAt: new Date().toISOString(),
        },
      })

      return Response.json(
        {
          userText,
          message: createdMessage,
          source: 'voice',
        },
        { status: 200, headers: corsHeaders },
      )
    }

    return Response.json({ error: 'Requête invalide.' }, { status: 400, headers: corsHeaders })
  } catch (error: any) {
    console.error('Erreur voice route:', error)

    return Response.json(
      { error: error?.message || 'Erreur serveur voice.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
