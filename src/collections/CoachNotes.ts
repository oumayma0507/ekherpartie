import type { CollectionConfig } from 'payload'

export const CoachNotes: CollectionConfig = {
  slug: 'coach-notes',
  admin: {
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      label: 'Titre',
    },
    {
      name: 'session',
      type: 'relationship',
      relationTo: 'coaching-sessions',
      required: true,
      label: 'Session',
    },
    {
      name: 'student',
      type: 'relationship',
      relationTo: 'students',
      required: true,
      label: 'Étudiant',
    },
    {
      name: 'coach',
      type: 'relationship',
      relationTo: 'coaches',
      required: true,
      label: 'Coach',
    },
    {
      name: 'note',
      type: 'textarea',
      required: true,
      label: 'Note',
    },
    {
      name: 'createdAt',
      type: 'date',
      required: true,
      defaultValue: () => new Date().toISOString(),
      label: 'Date de création',
    },
  ],
}
