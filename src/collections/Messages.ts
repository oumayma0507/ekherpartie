import type { CollectionConfig } from 'payload'

export const Messages: CollectionConfig = {
  slug: 'messages',
  admin: {
    useAsTitle: 'content',
  },
  fields: [
    {
      name: 'session',
      type: 'relationship',
      relationTo: 'coaching-sessions',
      required: true,
      label: 'Session',
    },
    {
      name: 'senderType',
      type: 'select',
      required: true,
      options: [
        {
          label: 'Étudiant',
          value: 'student',
        },
        {
          label: 'Coach',
          value: 'coach',
        },
        {
          label: 'IA',
          value: 'ai',
        },
      ],
      label: 'Type expéditeur',
    },
    {
      name: 'senderUser',
      type: 'relationship',
      relationTo: 'users',
      required: false,
      label: 'Utilisateur expéditeur',
    },
    {
      name: 'content',
      type: 'textarea',
      required: true,
      label: 'Contenu',
    },
    {
      name: 'audioUrl',
      type: 'text',
      label: 'URL audio',
    },
    {
      name: 'transcript',
      type: 'textarea',
      label: 'Transcription',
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
