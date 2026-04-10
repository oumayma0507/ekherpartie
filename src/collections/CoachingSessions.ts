import type { CollectionConfig } from 'payload'

export const CoachingSessions: CollectionConfig = {
  slug: 'coaching-sessions',
  admin: {
    useAsTitle: 'sessionLabel',
  },
  fields: [
    {
      name: 'sessionLabel',
      type: 'text',
      required: true,
      label: 'Titre de session',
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
      required: false,
      label: 'Coach réel',
    },
    {
      name: 'mode',
      type: 'select',
      required: true,
      defaultValue: 'smart',
      options: [
        {
          label: 'Smart Coach',
          value: 'smart',
        },
        {
          label: 'Coach Réel',
          value: 'real',
        },
      ],
      label: 'Mode',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'open',
      options: [
        {
          label: 'Ouverte',
          value: 'open',
        },
        {
          label: 'Fermée',
          value: 'closed',
        },
      ],
      label: 'Statut',
    },
    {
      name: 'startedAt',
      type: 'date',
      required: true,
      defaultValue: () => new Date().toISOString(),
      label: 'Début',
    },
    {
      name: 'endedAt',
      type: 'date',
      label: 'Fin',
    },
  ],
}
