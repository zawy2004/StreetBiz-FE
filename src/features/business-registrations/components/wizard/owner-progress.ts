import type { useNewRegistrationStore } from '../../new-registration-store';

type DraftState = ReturnType<typeof useNewRegistrationStore.getState>;

export type OwnerSection = 'scan' | 'owner' | 'business' | 'members' | 'commitment';

export type OwnerRequirement = {
  /** Same key the step's `submit` uses for its error. */
  key: string;
  section: OwnerSection;
  label: string;
  filled: boolean;
};

/**
 * The twelve things step 3's "Tiếp tục" checks, with the same presence tests
 * (`submit` stays the source of truth). Used only to show "x/12" and which
 * section is complete; nothing here blocks or flags anything early.
 */
export function ownerRequirements(d: DraftState): OwnerRequirement[] {
  return [
    { key: 'ownerDateOfBirth', section: 'owner', label: 'ngày sinh', filled: !!d.ownerDateOfBirth },
    { key: 'ownerGender', section: 'owner', label: 'giới tính', filled: !!d.ownerGender },
    {
      key: 'ownerNationality',
      section: 'owner',
      label: 'quốc tịch',
      filled: !!d.ownerNationality.trim(),
    },
    {
      key: 'idExpiryDate',
      section: 'owner',
      label: 'ngày hết hạn căn cước',
      filled: !!d.idExpiryDate,
    },
    {
      key: 'permanentAddress',
      section: 'owner',
      label: 'nơi thường trú',
      filled: !!d.permanentAddress.trim(),
    },
    {
      key: 'registrationForm',
      section: 'members',
      label: 'chủ thể thành lập',
      filled:
        d.registrationForm !== 'HOUSEHOLD' ||
        d.householdMembers.filter((m) => m.fullName.trim()).length >= 2,
    },
    {
      key: 'foodSafetyCommitment',
      section: 'commitment',
      label: 'cam kết an toàn thực phẩm',
      filled: !!d.foodSafetyCommitment,
    },
  ];
}
