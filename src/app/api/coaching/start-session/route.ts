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

// TODO: Kharrej el declaration mta3 el payload 3la bara bech ma yab9ach yloadi fel config m3a kol request
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { studentId, coachId, mode } = body

    if (!studentId || !mode) {
      return Response.json(
        { error: 'studentId et mode sont obligatoires.' },
        { status: 400, headers: corsHeaders },
      )
    }

    if (!['smart', 'real'].includes(mode)) {
      return Response.json(
        { error: 'mode invalide. Utilisez smart ou real.' },
        { status: 400, headers: corsHeaders },
      )
    }

    const payload = await getPayload({ config })

    const createdSession = await payload.create({
      collection: 'coaching-sessions',
      data: {
        sessionLabel: `Session ${mode} - ${new Date().toLocaleString('fr-FR')}`,
        student: studentId,
        coach: mode === 'real' ? coachId || null : null,
        mode,
        status: 'open',
        startedAt: new Date().toISOString(),
      },
    })

    return Response.json(
      {
        message: 'Session créée avec succès.',
        session: createdSession,
      },
      { status: 201, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur start-session:', error)

    return Response.json(
      { error: 'Erreur serveur lors de la création de la session.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
