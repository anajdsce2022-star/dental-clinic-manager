import type { NavigateFunction } from 'react-router-dom'

export function requestClinicRecordDeletion(
  navigate: NavigateFunction,
  {
    recordType,
    recordId,
    displayId = recordId,
    patientRecordKey = null,
  }: {
    recordType: string
    recordId: string
    displayId?: string
    patientRecordKey?: string | null
  },
) {
  navigate('/helpdesk', {
    state: {
      ticketDraft: {
        category: 'data_deletion',
        priority: 'normal',
        subject: `${recordType} deletion request`,
        description: `Please review the ${recordType.toLowerCase()} ${displayId} and advise on the approved deletion process. No clinic data has been changed.`,
        patientRecordKey,
      },
    },
  })
}
