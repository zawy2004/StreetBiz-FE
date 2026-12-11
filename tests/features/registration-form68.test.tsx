import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core/api/problem';
import { vendorRegistrationApi } from '@/core/api';
import { resetBusinessLineCatalog } from '@/features/business-registrations/business-line-catalog';
import { BusinessLinesTable } from '@/features/business-registrations/components/wizard/BusinessLinesTable';
import {
  commitments,
  filingProblems,
  householdBusinessName,
  stepOfField,
  vndInWords,
} from '@/features/business-registrations/form68';
import { requiredSlots, type DraftBusinessLine } from '@/features/business-registrations/new-registration-store';

vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetBusinessLineCatalog();
});

describe('Mẫu số 1 wording', () => {
  it('prints the name the way the form does, once', () => {
    expect(householdBusinessName('  bún bò   cô Ba ')).toBe('HỘ KINH DOANH BÚN BÒ CÔ BA');
    expect(householdBusinessName('Hộ kinh doanh Bún bò')).toBe('HỘ KINH DOANH BÚN BÒ');
    expect(householdBusinessName('')).toBe('HỘ KINH DOANH …');
  });

  it('writes the capital in words', () => {
    expect(vndInWords(0)).toBe('Không đồng');
    expect(vndInWords(25_500_000)).toBe('Hai mươi lăm triệu năm trăm nghìn đồng');
    expect(vndInWords(1_005_000)).toBe('Một triệu không trăm lẻ năm nghìn đồng');
    expect(vndInWords(21_000)).toBe('Hai mươi mốt nghìn đồng');
  });

  it('lists four commitments, the premises one only when trading at the premises', () => {
    expect(commitments(false, false).map((c) => c.key)).toEqual([
      'commitDataSharing',
      'commitEligibility',
      'commitPremises',
      'commitTruthful',
    ]);
    expect(commitments(false, true).map((c) => c.key)).not.toContain('commitPremises');
    expect(commitments(true, true)[0]!.text).toMatch(/^Bản thân và các thành viên hộ gia đình/);
    expect(commitments(false, true)[0]!.text).toMatch(/^Bản thân đồng ý/);
  });
});

describe('a refused filing', () => {
  it('keeps every finding with its HKD code', () => {
    const error = new ApiError('validation_error', 400, 'Có lỗi', {
      businessLines: ['HKD-06: Chọn đúng một ngành chính.'],
      commitTruthful: ['HKD-13: Thiếu cam kết.'],
      displayName: ['Tên quá dài.'],
    });
    expect(filingProblems(error)).toEqual([
      { field: 'businessLines', code: 'HKD-06', message: 'HKD-06: Chọn đúng một ngành chính.' },
      { field: 'commitTruthful', code: 'HKD-13', message: 'HKD-13: Thiếu cam kết.' },
      { field: 'displayName', code: null, message: 'Tên quá dài.' },
    ]);
    expect(filingProblems(new Error('x'))).toEqual([]);
  });

  it('sends each field to the step that holds it', () => {
    expect(stepOfField('entryRoute')).toBe('type');
    expect(stepOfField('householdBusinessCode')).toBe('type');
    expect(stepOfField('ownerDateOfBirth')).toBe('owner');
    expect(stepOfField('householdMembers[1].idNumber')).toBe('owner');
    expect(stepOfField('foodSafetyCommitment')).toBe('owner');
    expect(stepOfField('businessLines[0].lineCode')).toBe('details');
    expect(stepOfField('capitalAmount')).toBe('details');
    expect(stepOfField('commitPremises')).toBe('evidence');
  });
});

describe('documents for a household filing', () => {
  const member = (fullName: string) => ({
    fullName,
    dateOfBirth: '',
    idNumber: '',
    relationshipToOwner: '',
    capitalContribution: '',
    gender: '' as const,
    nationality: 'Việt Nam',
    ethnicity: '',
    permanentAddress: '',
    currentAddress: '',
  });

  it('does not ask the owner (row 1) for a second ID card', () => {
    const members = [member('Nguyễn Văn A'), member('Trần Thị B')];
    const ids = (slots: ReturnType<typeof requiredSlots>) =>
      slots.filter((s) => s.type === 'HOUSEHOLD_MEMBER_ID').map((s) => s.label);
    expect(ids(requiredSlots(members))).toHaveLength(2);
    expect(ids(requiredSlots(members, true))).toEqual(['CCCD/hộ chiếu của Trần Thị B']);
  });
});

function Table({ start }: { start: DraftBusinessLine[] }) {
  const [lines, setLines] = useState(start);
  return (
    <>
      <BusinessLinesTable lines={lines} onChange={setLines} />
      <output data-testid="state">{JSON.stringify(lines)}</output>
    </>
  );
}
const state = () => JSON.parse(screen.getByTestId('state').textContent!) as DraftBusinessLine[];

describe('business lines table (mục 3)', () => {
  const CATALOGUE = [
    { code: '4724', name: 'Bán lẻ sản phẩm thuốc lá, thuốc lào trong các cửa hàng chuyên doanh', isConditional: true, isFoodRelated: false, keywords: 'bán thuốc lá, thuốc lào' },
    { code: '5610', name: 'Nhà hàng và các dịch vụ ăn uống phục vụ lưu động', isConditional: false, isFoodRelated: true, keywords: 'quán ăn, phở, bánh mì' },
    { code: '5630', name: 'Dịch vụ phục vụ đồ uống', isConditional: false, isFoodRelated: true, keywords: 'trà đá, cà phê, nước mía' },
  ];
  const loadCatalogue = () =>
    vi.spyOn(vendorRegistrationApi, 'searchBusinessLines').mockResolvedValue(CATALOGUE);

  it('opens the whole catalogue on a tap, with everyday examples, and loads it once', async () => {
    const search = loadCatalogue();
    render(<Table start={[{ lineCode: '', lineName: '', isMain: true }]} />);

    fireEvent.focus(screen.getByLabelText('Tên ngành 1'));

    expect(await screen.findAllByRole('option')).toHaveLength(3);
    expect(screen.getByText('VD: trà đá, cà phê, nước mía')).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('');
  });

  it('finds a line by the dish a vendor sells, accents ignored, and fills its code', async () => {
    loadCatalogue();
    render(<Table start={[{ lineCode: '', lineName: '', isMain: true }]} />);
    const name = screen.getByLabelText('Tên ngành 1');
    fireEvent.focus(name);
    await screen.findAllByRole('option');

    fireEvent.change(name, { target: { value: 'tra da' } });

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    fireEvent.click(options[0]!);
    expect(state()[0]).toMatchObject({ lineCode: '5630', lineName: 'Dịch vụ phục vụ đồ uống', isMain: true });
  });

  it('picks with the keyboard and warns about a conditional line', async () => {
    loadCatalogue();
    render(<Table start={[{ lineCode: '', lineName: '', isMain: true }]} />);
    const name = screen.getByLabelText('Tên ngành 1');
    fireEvent.focus(name);
    await screen.findAllByRole('option');

    fireEvent.change(name, { target: { value: 'thuốc' } });
    fireEvent.keyDown(name, { key: 'Enter' });

    expect(state()[0]).toMatchObject({ lineCode: '4724', isConditional: true });
    expect(screen.getByText(/HKD-07/)).toBeInTheDocument();
  });

  it('fills the name from a known code and flags an unknown one', async () => {
    loadCatalogue();
    render(<Table start={[{ lineCode: '', lineName: '', isMain: true }]} />);
    fireEvent.focus(screen.getByLabelText('Tên ngành 1'));
    await screen.findAllByRole('option');
    const code = screen.getByLabelText('Mã ngành 1');

    fireEvent.change(code, { target: { value: '5610' } });
    expect(state()[0]).toMatchObject({ lineCode: '5610', lineName: 'Nhà hàng và các dịch vụ ăn uống phục vụ lưu động' });

    fireEvent.change(code, { target: { value: '9999' } });
    expect(screen.getByText('Mã không có trong danh mục')).toBeInTheDocument();
  });

  it('offers the catalogue on an extra line too, which may still be typed freely', async () => {
    loadCatalogue();
    render(<Table start={[{ lineCode: '5610', lineName: 'Ăn uống', isMain: true }]} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Thêm ngành' }));
    const second = screen.getByLabelText('Tên ngành 2');

    fireEvent.focus(second);
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    fireEvent.change(second, { target: { value: 'cà phê' } });
    fireEvent.click(screen.getByRole('option'));
    expect(state()[1]).toMatchObject({ lineCode: '5630', isMain: false });

    fireEvent.change(second, { target: { value: 'Bán vé số' } });
    expect(screen.getByText(/dòng này vẫn được ghi theo tên bạn gõ/)).toBeInTheDocument();
    expect(state()[1]).toMatchObject({ lineCode: '', lineName: 'Bán vé số' });
  });

  it('adds a free-typed line and moves the main mark; removing the main line passes it on', () => {
    render(<Table start={[{ lineCode: '5610', lineName: 'Ăn uống', isMain: true }]} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Thêm ngành' }));
    fireEvent.change(screen.getByLabelText('Tên ngành 2'), { target: { value: 'Bán nước giải khát' } });
    fireEvent.click(screen.getByLabelText('Ngành chính: dòng 2'));
    expect(state().map((l) => l.isMain)).toEqual([false, true]);

    fireEvent.click(screen.getByLabelText('Xoá ngành 2'));
    expect(state()).toEqual([{ lineCode: '5610', lineName: 'Ăn uống', isMain: true }]);
  });
});
