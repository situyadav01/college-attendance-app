// Edit these lists to match your college
export const BRANCHES = ["ECE", "CSE", "ME", "CE", "CYB", "EE"];
export const BRANCH_LABELS = {
  ECE: "ECE — Electronics & Communication",
  CSE: "CSE — Computer Science",
  ME: "ME — Mechanical Engineering",
  CE: "CE — Civil Engineering",
  CYB: "CYB — Cyber Security",
  EE: "EE — Electrical Engineering",
};
export const BATCHES = ["2k24-28", "2k25-29", "2k26-30", "2k27-31"];

// Reference presets for the one-time /setup screen when another college installs its own copy
export const COLLEGE_PRESETS = [
  { code: "107", name: "MIT Muzaffarpur", city: "Muzaffarpur" },
  { code: "108", name: "Bhagalpur College of Engineering (BCE)", city: "Bhagalpur" },
  { code: "109", name: "Nalanda College of Engineering (NCE)", city: "Nalanda" },
  { code: "110", name: "Gaya College of Engineering (GCE)", city: "Gaya" },
  { code: "111", name: "Darbhanga College of Engineering (DCE)", city: "Darbhanga" },
  { code: "113", name: "Motihari College of Engineering (MCE)", city: "Motihari" },
  { code: "135", name: "Government Engineering College, Vaishali", city: "Vaishali" },
  { code: "146", name: "Government Engineering College, West Champaran", city: "West Champaran" },
  { code: "149", name: "Government Engineering College, Gopalganj", city: "Gopalganj" },
  { code: "151", name: "Government Engineering College, Siwan", city: "Siwan" },
];
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];
export const MIN_ATTENDANCE = 75;

export const branchLabel = (code, fallbackName) => {
  const key = String(code || "").trim().toUpperCase();
  return BRANCH_LABELS[key] || (fallbackName ? `${key} — ${fallbackName}` : key);
};

export const errMsg = (e) => e?.response?.data?.message || e?.message || "Something went wrong";

// local date (not UTC) as YYYY-MM-DD
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const todayName = () => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];
