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

type RouteContext = {
  params: Promise<{
    sessionId: string
  }>
}

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { sessionId } = await context.params

    if (!sessionId) {
      return Response.json(
        { error: 'sessionId est obligatoire.' },
        { status: 400, headers: corsHeaders },
      )
    }

    const payload = await getPayload({ config })

    const messages = await payload.find({
      collection: 'messages',
      where: {
        session: {
          equals: sessionId,
        },
      },
      sort: 'createdAt',
      limit: 100,
    })

    return Response.json(
      {
        message: 'Messages récupérés avec succès.',
        docs: messages.docs,
      },
      { status: 200, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur get-messages:', error)

    return Response.json(
      { error: 'Erreur serveur lors de la récupération des messages.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
