import type { CollectionConfig } from 'payload'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'fullName',
  },
  auth: true,
  fields: [
    {
      name: 'fullName',
      type: 'text',
      required: true,
      label: 'Nom complet',
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'student',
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
          label: 'Admin',
          value: 'admin',
        },
      ],
      label: 'Rôle',
    },
  ],
}
