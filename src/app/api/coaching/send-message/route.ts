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
    const { sessionId, content, senderType, senderUser } = body

    if (!sessionId || !content || !senderType) {
      return Response.json(
        { error: 'sessionId, content et senderType sont obligatoires.' },
        { status: 400, headers: corsHeaders },
      )
    }

    if (!['student', 'coach', 'ai'].includes(senderType)) {
      return Response.json({ error: 'senderType invalide.' }, { status: 400, headers: corsHeaders })
    }

    const payload = await getPayload({ config })

    const createdMessage = await payload.create({
      collection: 'messages',
      data: {
        session: sessionId,
        senderType,
        senderUser: senderUser || null,
        content,
        createdAt: new Date().toISOString(),
      },
    })

    return Response.json(
      {
        message: 'Message enregistré avec succès.',
        data: createdMessage,
      },
      { status: 201, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur send-message:', error)

    return Response.json(
      { error: 'Erreur serveur lors de l’enregistrement du message.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
