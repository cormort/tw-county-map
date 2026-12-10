import { createContext } from 'react';

/**
 * 部會預設檢視（`?ministry=`）：每個部會挑一組跟職權相關的指標。
 * 第一個＝切換部會時地圖預設的指標；總覽頁把這組排第一，強弱項只看這組。
 * ponytail: 清單人工挑選，沒有政策目標值；部會要 KPI 對照時再加 target 欄位。
 */
export interface Ministry { name: string; keys: string[] }

export const MINISTRIES: Ministry[] = [
  { name: '內政部', keys: ['pop_growth_rate', 'net_migration_rate', 'population', 'density', 'birth_rate', 'elderly_ratio', 'aging_speed', 'new_residents_per1000', 'house_price', 'price_to_income', 'traffic_death_rate', 'pedestrian_death_rate'] },
  { name: '衛福部', keys: ['ltc_per1000_elderly', 'ltc_points', 'beds_per10k', 'physicians_per10k', 'doctors_all_per10k', 'institutions_per10k', 'nhi_coverage', 'elderly_ratio', 'old_dependency', 'aging_speed', 'death_rate', 'birth_rate'] },
  { name: '教育部', keys: ['primary_outlook', 'pupils_per_primary_school', 'age_preschool', 'age_primary', 'birth_rate', 'young_dependency', 'schools_kindergarten', 'schools_primary', 'schools_junior', 'schools_senior', 'schools_college', 'age_college_ratio'] },
  { name: '勞動部', keys: ['unemployment', 'labor_insured_per1000', 'national_pension_ratio', 'income', 'old_dependency', 'companies_per1000', 'factories_per10k'] },
  { name: '經濟部', keys: ['companies_per1000', 'company_capital', 'businesses_per1000', 'factories_per10k', 'elec_per_capita', 'elec_industry_share', 'elec_growth', 'solar_capacity_per_capita', 'renewable_capacity', 'labor_insured_per1000'] },
  { name: '交通部', keys: ['traffic_death_rate', 'pedestrian_death_rate', 'cars_per1000', 'motorcycles_per1000', 'transport_cost_per_household', 'ev_charging_per10k_cars', 'ev_charging_per100k_pop'] },
  { name: '農業部', keys: ['farmland_ratio', 'farmland', 'elderly_ratio', 'pop_growth_rate', 'net_migration_rate', 'income'] },
  { name: '環境部', keys: ['air_pm25', 'air_aqi', 'recycling_rate', 'waste_per_capita_daily', 'sewage_treatment_rate', 'sewage_public_rate', 'elec_per_capita', 'solar_capacity_per_capita'] },
  { name: '財政部', keys: ['own_revenue_ratio', 'subsidy_per_capita', 'tax_revenue_per_capita', 'local_tax_per_capita', 'debt_per_capita', 'expenditure_per_capita', 'tax_filing_avg_income', 'tax_filing_effective_rate'] },
  { name: '國發會', keys: ['pop_growth_rate', 'net_migration_rate', 'aging_speed', 'primary_outlook', 'own_revenue_ratio', 'subsidy_per_capita', 'income', 'unemployment', 'price_to_income'] },
];

export const ministryOf = (name: string) => MINISTRIES.find((m) => m.name === name) ?? null;

/** 目前選的部會（header 的「部會」）；null＝不限 */
export const MinistryContext = createContext<Ministry | null>(null);
