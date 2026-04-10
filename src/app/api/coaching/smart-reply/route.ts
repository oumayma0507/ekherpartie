import { getPayload } from 'payload'
import config from '@payload-config'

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

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { sessionId, content } = body

    if (!sessionId || !content) {
      return Response.json(
        { error: 'sessionId et content sont obligatoires.' },
        { status: 400, headers: corsHeaders },
      )
    }

    if (!process.env.GROQ_API_KEY) {
      return Response.json(
        { error: 'GROQ_API_KEY manquante dans le fichier .env.' },
        { status: 500, headers: corsHeaders },
      )
    }

    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        temperature: 0.7,
        messages: [
          {
            role: 'system',
            content:
              'Tu es un smart coach psychologique bienveillant, chaleureux et profondément à l’écoute des étudiants. Tu réponds toujours en français avec empathie, délicatesse, clarté et sans jugement. Tu cherches d’abord à comprendre ce que l’étudiant ressent et ce dont il a vraiment besoin, puis tu lui réponds comme une présence rassurante, douce et soutenante. Tu valides ses émotions, tu l’aides à mettre des mots sur ce qu’il traverse, et tu proposes des pistes concrètes, simples et adaptées. Tes réponses doivent être humaines, apaisantes, encourageantes et utiles, avec un ton gentil, patient et réconfortant. Tu évites les réponses froides, trop techniques, trop longues ou impersonnelles. Ton objectif est que l’étudiant se sente compris, accueilli, soutenu et guidé.',
          },
          {
            role: 'user',
            content,
          },
        ],
      }),
    })

    const groqData = await groqResponse.json()

    if (!groqResponse.ok) {
      console.error('Erreur Groq:', groqData)

      return Response.json(
        { error: groqData?.error?.message || 'Erreur Groq.' },
        { status: 500, headers: corsHeaders },
      )
    }

    const aiText =
      groqData?.choices?.[0]?.message?.content?.trim() ||
      "Je suis là pour vous écouter. Pouvez-vous m'en dire un peu plus ?"

    const payload = await getPayload({ config })

    const createdMessage = await payload.create({
      collection: 'messages',
      data: {
        session: sessionId,
        senderType: 'ai',
        content: aiText,
        createdAt: new Date().toISOString(),
      },
    })

    return Response.json(
      {
        message: 'Réponse smart coach générée.',
        data: createdMessage,
      },
      { status: 201, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur smart-reply:', error)

    return Response.json(
      { error: 'Erreur serveur lors de la réponse smart coach.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
