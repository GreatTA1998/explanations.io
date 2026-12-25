// Last known activity per server, as YYYY-MM-DD (UTC).
// classes/{id} docs store no activity timestamp, and the web SDK cannot read a doc's updateTime,
// so this snapshot seeds history: the latest Firestore updateTime of the server doc, its blackboards, or its rooms,
// read on 2026-12-25. A newer `lastActivityAt` written on the server doc (on visit or video save) takes precedence.
export const SERVER_LAST_ACTIVITY = {
  'dcc6JqA2L0lYi6ypRG23': '2026-11-16', // 18.01A PSET Lounge
  'Em9gOOKEm4GmwJCyiqA2': '2023-10-17', // 5.12 TR1
  'bDMX7IJWPGi7d3WNpGas': '2026-11-16', // 6.002
  'IXhQyVxCgHZ15edcPunj': '2024-02-19', // 6.011
  'mTnZ7eRxpTvmMhCr7IEn': '2024-03-27', // 6.046
  'O00mSbBEYQxTnv3cKkbe': '2024-02-29', // 8.01
  'VEVL0hjTz9LW5Em7njm6': '2024-03-03', // 8.044 - SP21
  'VO6HzHDYfQbIy3NmMzJU': '2024-02-02', // 8.05
  'MzrqSgxApdUXAwetH4Ak': '2024-11-09', // Accounting for founders
  '1VlfiLeBsD2W7EFSqdXe': '2024-05-08', // Advanced CSS
  'I90n3qyz45VmY0azjbhh': '2026-12-25', // Algebra and Number Theory
  'SnG68Y17TL3zyDnoKNPh': '2025-03-14', // Baseball mechanics
  'NhaNEatnJ4ZgE8qm8Q5p': '2024-11-25', // Chemistry
  'KmYgj6tUie6wwj9PtvCE': '2026-11-17', // Combinatorial Analysis
  'xiyoHAZacrOi9Loh5dL4': '2024-03-02', // Combinatorial optimization
  'JhV0IGMahGGYnj9YHEZR': '2026-10-16', // Counting and Probability
  'Seb8rbA3Iek3LxTb2Tjo': '2024-03-27', // Design & Analysis of Algorithms
  '4CLKN4Jon5WHdKlpeKPj': '2024-02-19', // DevavratShah
  'v4sszyDUuztLfRiR5V21': '2024-12-24', // Differential Equations
  'dat153qkJtTcHf9Fbm1B': '2026-11-19', // Electricity & Magnetism
  'a7LJKJJD8sGwNhTDjVF7': '2026-12-25', // Elton\'s personal server
  'aZlRYiBijBswh8alcZVh': '2024-03-27', // ES.8012
  'hEz63z87CrscviDYVZG3': '2024-02-26', // ES.802 Mohamed
  'YzcdMfEIHNsqpWz50eNI': '2024-02-19', // ES.S30
  'vEGSlo8YSd2LyNNnXlBs': '2024-07-02', // ESG
  'mDbUrvjy4pe8Q5s5wyoD': '2024-12-24', // Explain
  't5ZxK9RQcWBCHBeKFhcc': '2026-12-03', // explanations.io
  'SifuBglyIefGej71TvS2': '2025-11-02', // Geometry
  'xeepi1JBFbZp2aOCvUky': '2026-12-23', // Golf Match Play
  'pdzI3akyktSB1TIW2tFl': '2025-05-06', // Haircut
  'rDMDgA8gvjDuBaboHWbe': '2026-12-03', // Immigration & visas
  'uRNISfkw0mE404Zn4GgH': '2026-12-14', // intentions.life
  'AmiOUiCu4qnuSuE0iBJ4': '2024-10-10', // Intro to AI Security
  'USb1mGxeLqufbgbPhSbV': '2024-03-27', // Intro to Algorithms
  'AsUl1VWQ7zzxZsD5epL7': '2024-11-28', // Intro to Machine Learning
  'bHZYaNXQaU89l7VCrOG8': '2023-10-17', // IP21 Physics 1
  'UELhHQ5vxbS1I788GnVr': '2026-12-03', // Japanese language
  'lvzQqyZIV1wjwYnRV9hn': '2026-12-01', // Linear Algebra
  'L1Dy9BzqUbgJ2Dp2mDoq': '2024-07-10', // MAT 282: Bunker Hill Community College
  'qfWJFR2xTm9vYOJFXYfJ': '2024-07-05', // Mechanics of Materials
  'Mev5x66mSMEvNz3rijym': '2026-11-16', // Microeconomics
  'MwccV3HgYtFsx782yG2r': '2025-01-24', // Multivariable Calculus
  '6T6EwDW2aVjDhvqWmjji': '2026-12-14', // My Own Life
  'yEUlEZOeBGr9FsxzamGW': '2026-11-16', // NOVA
  'HdGqQ5ii3uyMIB4nNskb': '2026-12-13', // NTU Rugby
  'zcMu34icHRowTL2L871d': '2024-04-11', // Physics-based animation
  '3Nhk0gpkOT5pGvdjg6EK': '2024-08-20', // Probabilities
  'iJjxPwDZVjTBpVStB4hE': '2024-03-28', // Real Analysis 1
  'KsPz7BOExANWvkaauNKE': '2024-12-09', // Side projects
  'ibP5Bu6hCHYv95NuKNAf': '2024-07-02', // SPUR+
  'rMpzpTnnQsoEx0koM0xY': '2024-07-16', // Statistical Mechanics
  'UJOJLtZnrzMjZIlo2bwX': '2024-09-25', // Statistics
  'kKgvfm7D6CmB2vOOPajb': '2024-11-25', // Taiwan
  'cMvgsz0I8EhOiTxvO46y': '2026-12-23', // test
  'pHiRXjCOToIQJYBwAeAq': '2024-07-01', // Tuks of Niks
  'WFKLWw4jZFUJwNfgBJMD': '2025-12-09', // web dev
  'LusmKftQWMThfcORGeog': '2026-11-23', // 黄律師
}
