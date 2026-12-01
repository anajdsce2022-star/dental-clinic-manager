import type { NavigateFunction } from 'react-router-dom'
import type { ClinicRecordCollection } from './clinicRecordSections'

export function requestClinicRecordDeletion(
  navigate: NavigateFunction,
  {
    recordType,
    recordId,
    displayId = recordId,
    patientRecordKey = null,
    collection,
  }: {
    recordType: string
    recordId: string
    displayId?: string
    patientRecordKey?: string | null
    collection?: ClinicRecordCollection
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
        targetCollection: collection ?? null,
        targetRecordKey: collection ? recordId : null,
      },
    },
  })
}
