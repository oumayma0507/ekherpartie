import type { CollectionConfig } from 'payload'

export const Students: CollectionConfig = {
  slug: 'students',
  admin: {
    useAsTitle: 'studentCode',
  },
  fields: [
    {
      name: 'studentCode',
      type: 'text',
      required: true,
      unique: true,
      label: 'Code étudiant',
    },
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      label: 'Compte utilisateur',
    },
    {
      name: 'level',
      type: 'text',
      label: 'Niveau',
    },
    {
      name: 'speciality',
      type: 'text',
      label: 'Spécialité',
    },
    {
      name: 'notesSummary',
      type: 'textarea',
      label: 'Résumé des notes',
    },
  ],
}
