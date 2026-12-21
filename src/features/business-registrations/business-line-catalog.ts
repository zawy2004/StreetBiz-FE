import { useEffect, useState } from 'react';

import { vendorRegistrationApi, type ApiBusinessLine } from '@/core/api';
import { isLiveApi } from '@/core/config/env';

/**
 * Mẫu số 1 mục 3: the business-line catalogue (level-4 codes of the Hệ thống ngành kinh tế Việt
 * Nam, Quyết định 27/2018/QĐ-TTg) the picker offers on every line. It is a few dozen rows, so it
 * is loaded once and filtered here as the vendor types: by code, by official name, or by the
 * everyday words a vendor actually uses ("trà đá" finds 5630). Accents and case are ignored.
 */

/** Offline demo copy of db/StreetBiz_SQL_Server.sql's BusinessLineCatalog (same codes and words). */
export const DEMO_BUSINESS_LINES: ApiBusinessLine[] = [
  { code: '1071', name: 'Sản xuất các loại bánh từ bột', isConditional: false, isFoodRelated: true, keywords: 'làm bánh mì, bánh bao, bánh ngọt, bánh bông lan, bánh quy, lò bánh' },
  { code: '1074', name: 'Sản xuất mì ống, mỳ sợi và sản phẩm tương tự', isConditional: false, isFoodRelated: true, keywords: 'làm bún, phở tươi, mì sợi, bánh canh sợi, hủ tiếu sợi, miến' },
  { code: '1075', name: 'Sản xuất món ăn, thức ăn chế biến sẵn', isConditional: false, isFoodRelated: true, keywords: 'món ăn làm sẵn, cơm hộp làm sẵn bán sỉ, đồ ăn đóng hộp, thực phẩm chế biến sẵn' },
  { code: '1079', name: 'Sản xuất thực phẩm khác chưa được phân vào đâu', isConditional: false, isFoodRelated: true, keywords: 'nước mắm, tương ớt, nước chấm, mứt, ruốc, đồ khô tự làm' },
  { code: '4711', name: 'Bán lẻ lương thực, thực phẩm, đồ uống, thuốc lá, thuốc lào chiếm tỷ trọng lớn trong các cửa hàng kinh doanh tổng hợp', isConditional: false, isFoodRelated: true, keywords: 'tạp hóa, cửa hàng tiện lợi, minimart, cửa hàng bách hóa' },
  { code: '4721', name: 'Bán lẻ lương thực trong các cửa hàng chuyên doanh', isConditional: false, isFoodRelated: true, keywords: 'bán gạo, ngũ cốc, bột mì, đậu đỗ' },
  { code: '4722', name: 'Bán lẻ thực phẩm trong các cửa hàng chuyên doanh', isConditional: false, isFoodRelated: true, keywords: 'bán thịt, cá, hải sản, rau củ, trái cây, hoa quả, trứng, sữa' },
  { code: '4723', name: 'Bán lẻ đồ uống trong các cửa hàng chuyên doanh', isConditional: false, isFoodRelated: true, keywords: 'bán bia, rượu, nước ngọt, nước suối, nước giải khát đóng chai' },
  { code: '4724', name: 'Bán lẻ sản phẩm thuốc lá, thuốc lào trong các cửa hàng chuyên doanh', isConditional: true, isFoodRelated: false, keywords: 'bán thuốc lá, thuốc lào' },
  { code: '4781', name: 'Bán lẻ lương thực, thực phẩm, đồ uống, thuốc lá, thuốc lào lưu động hoặc tại chợ', isConditional: false, isFoodRelated: true, keywords: 'bán hàng rong, gánh hàng, xe đẩy trái cây, bán rau ở chợ, sạp chợ, bán dạo' },
  { code: '5610', name: 'Nhà hàng và các dịch vụ ăn uống phục vụ lưu động', isConditional: false, isFoodRelated: true, keywords: 'quán ăn, quán cơm, cơm gà, phở, bún, bún bò, mì quảng, bánh mì, bánh xèo, bánh căn, hủ tiếu, xe đẩy đồ ăn, ăn vặt, bánh tráng nướng, ốc' },
  { code: '5621', name: 'Cung cấp dịch vụ ăn uống theo hợp đồng không thường xuyên với khách hàng', isConditional: false, isFoodRelated: true, keywords: 'nấu tiệc, nấu cỗ, đám cưới, tiệc lưu động, đãi tiệc' },
  { code: '5629', name: 'Dịch vụ ăn uống khác', isConditional: false, isFoodRelated: true, keywords: 'suất ăn công nghiệp, cơm văn phòng theo hợp đồng, căng tin, bếp ăn tập thể' },
  { code: '5630', name: 'Dịch vụ phục vụ đồ uống', isConditional: false, isFoodRelated: true, keywords: 'trà đá, cà phê, cafe, nước mía, sinh tố, trà sữa, nước ép, chè, quán nước, quán bia, giải khát' },
];

/** Lower case, no accents, "đ" as "d", single spaces -- the backend's HkdProcedure.Fold. */
export function foldVi(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lines whose code starts with, or whose name or everyday words contain, the query. */
export function filterBusinessLines(
  catalogue: readonly ApiBusinessLine[],
  query: string,
): ApiBusinessLine[] {
  const key = foldVi(query);
  if (!key) return [...catalogue];
  return catalogue.filter(
    (l) =>
      l.code.startsWith(key) ||
      foldVi(l.name).includes(key) ||
      (l.keywords ? foldVi(l.keywords).includes(key) : false),
  );
}

export function findBusinessLine(
  catalogue: readonly ApiBusinessLine[],
  code: string,
): ApiBusinessLine | undefined {
  return catalogue.find((l) => l.code === code);
}

let loading: Promise<ApiBusinessLine[]> | null = null;

/** Test hook: forget the loaded catalogue. */
export function resetBusinessLineCatalog() {
  loading = null;
}

function loadCatalogue(): Promise<ApiBusinessLine[]> {
  if (!isLiveApi) return Promise.resolve(DEMO_BUSINESS_LINES);
  loading ??= vendorRegistrationApi.searchBusinessLines('').catch((err: unknown) => {
    loading = null; // a failed load is retried on the next mount
    throw err;
  });
  return loading;
}

/** The whole catalogue, loaded once per page; empty until it arrives or if it cannot load. */
export function useBusinessLineCatalog(): ApiBusinessLine[] {
  const [catalogue, setCatalogue] = useState<ApiBusinessLine[]>(isLiveApi ? [] : DEMO_BUSINESS_LINES);
  useEffect(() => {
    let alive = true;
    loadCatalogue()
      .then((lines) => alive && setCatalogue(lines))
      .catch(() => alive && setCatalogue([]));
    return () => {
      alive = false;
    };
  }, []);
  return catalogue;
}
