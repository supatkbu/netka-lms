export const PRIVACY_NOTICE_VERSION = "2026-10-20";
export const PRIVACY_NOTICE_DISPLAY_DATE = "20 October 2026";

// Governance dependency: these values must come from the authorized
// Legal/DPO review. Explicit placeholders must not be treated as approved text.
export const PRIVACY_NOTICE_LEGAL_STATUS = "PENDING LEGAL/DPO APPROVAL";

// Controller and contact details are Netka System's own, as published on https://netkasystem.com/
// (site footer, checked 2026-10-20). The site has no published privacy notice text to reuse (its
// "Privacy Notice" link says the notice is not published yet), so only these identity and contact
// facts come from there. The notice stays PENDING LEGAL/DPO APPROVAL, and the retention period
// below is still a placeholder: both need an authorised person, not a guess.
export const PRIVACY_NOTICE_CONTROLLER_NAME = "Netka System Co., Ltd.";
export const PRIVACY_NOTICE_CONTROLLER =
  `${PRIVACY_NOTICE_CONTROLLER_NAME} · 1 Soi Ramkhamhaeng 166 Yaek 2, Minburi, Bangkok 10510 Thailand · Tax ID 0105548030573`;
export const PRIVACY_NOTICE_CONTACT_LINES = [
  "Netka System Co., Ltd. · contact@netkasystem.com",
  "โทร +66 2978 6805, +66 2517 4993-4 (จันทร์–ศุกร์ 9:00–18:00 น.)",
];
export const PRIVACY_NOTICE_DPO_CONTACT_NOTE =
  "ช่องทางติดต่อเฉพาะของเจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล (DPO) จะระบุเมื่อ Legal/DPO อนุมัติประกาศฉบับนี้";
export const PRIVACY_NOTICE_RETENTION_PLACEHOLDER = "[LEGAL/HR TO APPROVE: retention period for each data category]";
