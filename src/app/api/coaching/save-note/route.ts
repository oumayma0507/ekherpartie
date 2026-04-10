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
    const { sessionId, studentId, coachId, title, note } = body

    if (!sessionId || !studentId || !coachId || !note) {
      return Response.json(
        { error: 'sessionId, studentId, coachId et note sont obligatoires.' },
        { status: 400, headers: corsHeaders },
      )
    }

    const payload = await getPayload({ config })

    const createdNote = await payload.create({
      collection: 'coach-notes',
      data: {
        title: title || `Note ${new Date().toLocaleString('fr-FR')}`,
        session: sessionId,
        student: studentId,
        coach: coachId,
        note,
        createdAt: new Date().toISOString(),
      },
    })

    return Response.json(
      {
        message: 'Note enregistrée avec succès.',
        data: createdNote,
      },
      { status: 201, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur save-note:', error)

    return Response.json(
      { error: 'Erreur serveur lors de l’enregistrement de la note.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
