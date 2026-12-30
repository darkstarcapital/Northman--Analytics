import type {
  CountryRiskDetail,
  CountryRiskVector,
  SubstitutabilityLevel,
  SupplyChainNode,
  SupplyChainProfile,
} from './supplyChain.ts';

/**
 * Bronze-Tier Industry + Country Value Chain Blueprint Library.
 *
 * STRICT DATA INTEGRITY RULES:
 * - Zero invented named companies, zero fake vendor contracts, zero fake `%` revenue numbers.
 * - Every node represents a realistic generic industry input/channel category (`exposurePct: null`,
 *   `basis: 'qualitative'`) tailored dynamically to the stock's HQ country and sector/industry.
 * - Every stock in the Indian & global equity universe matches a blueprint cleanly via
 *   scored fuzzy matching (with `diversified-general` universal fallback).
 */

interface BlueprintNodeTemplate {
  key: string;
  name: string;
  category: string;
  whatIsTraded: string;
  impactLine: string;
  substitutability: SubstitutabilityLevel;
  exposureLabel: string;
  countryScope: 'hq' | 'global' | 'export' | 'CN' | 'TW' | 'US' | 'EU' | 'IN' | 'JP' | 'KR' | 'AU' | 'DE';
  note: string;
}

export interface IndustryBlueprint {
  id: string;
  label: string;
  /** Scored phrases / keywords checked against industry, basicIndustry, sector, macroSector, and name */
  strongKeywords: string[];
  keywords: string[];
  summaryNote: string;
  suppliers: BlueprintNodeTemplate[];
  customers: BlueprintNodeTemplate[];
  chokepointTags: string[];
  primaryExternalCountries: Array<{
    code: string;
    severity: 'High' | 'Moderate' | 'Low';
    why: string;
    policyNote: string;
    fxNote: string;
    chokepointNote: string;
    mitigation: string;
  }>;
}

interface CountryMeta {
  code: string;
  name: string;
  economiaSlug?: string;
  defaultPolicy: string;
  defaultFx: string;
  defaultDelivery: string;
}

const COUNTRY_DIRECTORY: Record<string, CountryMeta> = {
  IN: {
    code: 'IN',
    name: 'India',
    economiaSlug: 'india',
    defaultPolicy: 'Domestic GST, PLI incentives, sectoral regulation (RBI/SEBI/MoD/CDSCO), and import duties shape margins.',
    defaultFx: 'INR volatility affects imported energy, components, and unhedged USD debt.',
    defaultDelivery: 'Monsoon seasonality, port congestion, and inland freight/power availability can pace volumes.',
  },
  US: {
    code: 'US',
    name: 'United States',
    economiaSlug: 'united-states',
    defaultPolicy: 'Federal tariff schedules, antitrust enforcement, export controls, and Fed rate cycles drive operating conditions.',
    defaultFx: 'USD functional reporting currency; strong dollar pressures translated international revenue.',
    defaultDelivery: 'Mature interstate logistics; watch grid interconnection queues and specialized labor bottlenecks.',
  },
  CN: {
    code: 'CN',
    name: 'China',
    economiaSlug: 'china',
    defaultPolicy: 'US/EU trade tariffs, industrial subsidies, export licensing, and domestic regulatory shifts.',
    defaultFx: 'CNY movements affect export cost competitiveness and global pricing pressure.',
    defaultDelivery: 'Deep manufacturing clusters offset by geopolitical/tariff rerouting risk.',
  },
  EU: {
    code: 'EU',
    name: 'European Union',
    defaultPolicy: 'EU DMA/DSA/CBAM carbon rules, environmental mandates, and industrial energy policy.',
    defaultFx: 'EUR swings translate directly into USD/INR revenue and export margins.',
    defaultDelivery: 'Integrated rail/port network; watch energy input pricing and cross-border compliance.',
  },
  DE: {
    code: 'DE',
    name: 'Germany',
    economiaSlug: 'germany',
    defaultPolicy: 'EU industrial/carbon policy (CBAM) and domestic energy transition regulations.',
    defaultFx: 'EUR exposure across global export contracts and energy imports.',
    defaultDelivery: 'High-precision industrial base sensitive to gas/electricity pricing.',
  },
  GB: {
    code: 'GB',
    name: 'United Kingdom',
    economiaSlug: 'united-kingdom',
    defaultPolicy: 'Post-Brexit customs checks, FCA/CMA regulation, and UK fiscal policy.',
    defaultFx: 'GBP fluctuations impact domestic import inflation and overseas earnings.',
    defaultDelivery: 'Established maritime/air corridors; modest border friction for EU parts.',
  },
  JP: {
    code: 'JP',
    name: 'Japan',
    economiaSlug: 'japan',
    defaultPolicy: 'BOJ rate normalization, industrial alliance subsidies, and export-control alignment.',
    defaultFx: 'USD/JPY moves heavily influence export margins and imported energy costs.',
    defaultDelivery: 'Reliable precision supply base with natural-disaster contingency planning.',
  },
  TW: {
    code: 'TW',
    name: 'Taiwan',
    defaultPolicy: 'Cross-strait geopolitical tension represents a systemic tail risk for global technology trade.',
    defaultFx: 'Most export tech contracts settle in USD, limiting direct TWD P&L swings.',
    defaultDelivery: 'High concentration in leading-node semiconductor fabrication and advanced packaging.',
  },
  KR: {
    code: 'KR',
    name: 'South Korea',
    defaultPolicy: 'Export-control alignment and industrial policy supporting memory, battery, and shipbuilding hubs.',
    defaultFx: 'KRW volatility impacts energy/raw-material import costs vs. USD export sales.',
    defaultDelivery: 'Tight global capacity in HBM memory, OLED panels, and EV battery cathodes.',
  },
  FR: {
    code: 'FR',
    name: 'France',
    economiaSlug: 'france',
    defaultPolicy: 'EU single-market regulations, industrial decarbonization rules, and defense/aviation policy.',
    defaultFx: 'EUR-denominated cost base against global export revenues.',
    defaultDelivery: 'Specialized aerospace, luxury, and industrial manufacturing clusters.',
  },
  CA: {
    code: 'CA',
    name: 'Canada',
    economiaSlug: 'canada',
    defaultPolicy: 'North American trade agreements (USMCA) and commodity/environmental permitting.',
    defaultFx: 'CAD tracks commodity cycles and US–Canada interest-rate differentials.',
    defaultDelivery: 'Strong resource corridors tied closely to US rail/pipeline access.',
  },
  AU: {
    code: 'AU',
    name: 'Australia',
    economiaSlug: 'australia',
    defaultPolicy: 'Critical-minerals policy, mining royalties, and China/Asia trade relations.',
    defaultFx: 'AUD swings reflect global bulk commodity and mineral prices.',
    defaultDelivery: 'Dedicated bulk export ports serving Asian industrial buyers.',
  },
  BR: {
    code: 'BR',
    name: 'Brazil',
    economiaSlug: 'brazil',
    defaultPolicy: 'Tax reform, agricultural/mining export policy, and central bank rate cycles.',
    defaultFx: 'BRL volatility creates margin swings between local costs and USD commodity exports.',
    defaultDelivery: 'Export infrastructure reliant on seasonal grain/iron-ore port throughput.',
  },
  ZA: {
    code: 'ZA',
    name: 'South Africa',
    economiaSlug: 'south-africa',
    defaultPolicy: 'Mining charter, energy utility stability, and trade export frameworks.',
    defaultFx: 'ZAR volatility shifts local mining/operating costs relative to USD metals.',
    defaultDelivery: 'Rail and grid reliability remain key operational watch items.',
  },
  GL: {
    code: 'GL',
    name: 'Global Markets',
    defaultPolicy: 'Cross-border trade tariffs, shipping route security, and global rate cycles.',
    defaultFx: 'Multi-currency exposure centered around USD benchmark pricing.',
    defaultDelivery: 'Ocean freight, air cargo, and chokepoint corridors (Suez, Malacca, Panama).',
  },
};

export function normalizeCountryCode(country?: string | null): string {
  const raw = (country ?? '').trim().toLowerCase();
  if (!raw || raw.includes('india')) return 'IN';
  if (raw.includes('united states') || raw === 'us' || raw === 'usa') return 'US';
  if (raw.includes('china') || raw.includes('hong kong')) return 'CN';
  if (raw.includes('taiwan')) return 'TW';
  if (raw.includes('south korea') || raw.includes('korea')) return 'KR';
  if (raw.includes('japan')) return 'JP';
  if (raw.includes('germany')) return 'DE';
  if (raw.includes('france')) return 'FR';
  if (raw.includes('united kingdom') || raw === 'uk' || raw.includes('britain')) return 'GB';
  if (raw.includes('canada')) return 'CA';
  if (raw.includes('australia')) return 'AU';
  if (raw.includes('brazil')) return 'BR';
  if (raw.includes('south africa')) return 'ZA';
  if (raw.includes('europe') || raw === 'eu' || raw.includes('ireland') || raw.includes('netherlands') || raw.includes('switzerland') || raw.includes('italy') || raw.includes('spain') || raw.includes('sweden')) return 'EU';
  return 'GL';
}

function mkSupplier(
  key: string,
  name: string,
  category: string,
  whatIsTraded: string,
  impactLine: string,
  substitutability: SubstitutabilityLevel = 'Dual-Source',
  countryScope: BlueprintNodeTemplate['countryScope'] = 'hq',
  exposureLabel = 'Core Input',
  note = 'Modeled industry input category; specific vendor names are not inferred without public filing verification.'
): BlueprintNodeTemplate {
  return { key, name, category, whatIsTraded, impactLine, substitutability, exposureLabel, countryScope, note };
}

function mkCustomer(
  key: string,
  name: string,
  category: string,
  whatIsTraded: string,
  impactLine: string,
  substitutability: SubstitutabilityLevel = 'Diversified / Commodity',
  countryScope: BlueprintNodeTemplate['countryScope'] = 'hq',
  exposureLabel = 'Revenue Channel',
  note = 'Modeled industry revenue channel; exact % mix requires company-specific segment disclosures.'
): BlueprintNodeTemplate {
  return { key, name, category, whatIsTraded, impactLine, substitutability, exposureLabel, countryScope, note };
}

export const INDUSTRY_BLUEPRINTS: IndustryBlueprint[] = [
  // 1. Defense & Aerospace
  {
    id: 'defense-aerospace',
    label: 'Defense & Aerospace',
    strongKeywords: ['aerospace', 'defense', 'defence', 'missile', 'ammunition', 'shipbuilding', 'avionics'],
    keywords: ['military', 'radar', 'weapons', 'combat', 'aircraft', 'spacecraft'],
    summaryNote: 'Long-cycle sovereign procurement businesses pairing specialized propulsion/electronics imports with multi-year defense order books and MRO sustainment.',
    chokepointTags: ['Export licensing (ITAR/EAR)', 'Aero-engine lead times', 'Sovereign budget cycles'],
    suppliers: [
      mkSupplier('eng', 'Propulsion & Engine OEMs', 'Propulsion', 'Jet, turboprop, or marine propulsion engines, FADEC controls & spares.', 'If delayed → Directly stalls platform delivery milestones & revenue.', 'Single-Source', 'US', 'Critical Input'),
      mkSupplier('elec', 'Avionics, Radars & Electronic Warfare', 'Defense Electronics', 'Radar arrays, mission computers, encrypted comms & optronics.', 'If constrained → Pushes out integration trials and acceptance.', 'Dual-Source', 'hq', 'Tier-1 Subsystem'),
      mkSupplier('alloys', 'Specialty Alloys & Composites', 'Raw Materials', 'Titanium, superalloys, carbon fiber & armored steel forgings.', 'If tight → Raises airframe/hull manufacturing lead times.', 'Dual-Source', 'global', 'Critical Material'),
      mkSupplier('struct', 'Precision Machining & MSME Sub-Assemblies', 'Structures', 'CNC aero-structures, wiring harnesses, castings & mechanical kits.', 'If bottlenecked → Minor assembly pacing; absorbable via multi-vendor base.', 'Diversified / Commodity', 'hq', 'Vendor Pool'),
      mkSupplier('semi', 'Radiation-Hardened & Mil-Grade Silicon', 'Semiconductors', 'Ruggedized FPGAs, RF chips & guidance microelectronics.', 'If restricted → Impacts seeker, radar & secure-comms production.', 'Single-Source', 'TW', 'Chokepoint Chip'),
    ],
    customers: [
      mkCustomer('gov', 'Domestic Ministry of Defence / Armed Forces', 'Sovereign Buyer', 'Combat platforms, munitions, radars & multi-year depot-level MRO.', 'If budget allocations shift → Primary swing factor for backlog & cash flow.', 'Single-Source', 'hq', 'Anchor Buyer'),
      mkCustomer('mro', 'Aftermarket MRO & Spare Parts', 'Sustainment', 'Recurring overhaul, life-extension upgrades & spares contracts.', 'If fleet utilization rises → Supports higher, steadier recurring margins.', 'Dual-Source', 'hq', 'Sticky Revenue'),
      mkCustomer('exp', 'Allied Export Defense & OEM Offsets', 'Exports', 'Export-approved defense systems & global civil/defense offset parts.', 'If export permits slow → Defers incremental international growth.', 'Dual-Source', 'export', 'Export Channel'),
      mkCustomer('space', 'Space Agencies & Civil Aviation', 'Adjacent Tech', 'Launch-vehicle structures, satellite payloads & civil aircraft MRO.', 'If deferred → Modest share relative to core sovereign defense.', 'Dual-Source', 'hq', 'Growth Optionality'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'High', why: 'Major source of aerospace propulsion, avionics, and ITAR-governed defense technology.', policyNote: 'ITAR/EAR export licensing controls govern transfers and upgrades.', fxNote: 'Imported propulsion and kits typically carry USD billing exposure.', chokepointNote: 'Global aero-engine casting/forging bottlenecks extend delivery times.', mitigation: 'Progressive domestic co-production and transfer-of-technology (ToT) programs.' },
      { code: 'EU', severity: 'Moderate', why: 'Key European propulsion, radar, and specialty composite supply hub.', policyNote: 'Dual-use export approvals across EU defense ministries.', fxNote: 'EUR-linked subsystem purchases require FX hedging.', chokepointNote: 'Specialized rotorcraft/missile component lead times.', mitigation: 'Joint ventures and multi-year spares buffer inventories.' },
    ],
  },

  // 2. IT Services & Consulting
  {
    id: 'it-services',
    label: 'IT Services & Consulting',
    strongKeywords: ['it services', 'it consulting', 'information technology', 'software services', 'bpo', 'bpm', 'outsourcing', 'system integration', 'computers - software'],
    keywords: ['consulting', 'digital engineering', 'er&d', 'tech services', 'staffing', 'it enabled'],
    summaryNote: 'Asset-light technology delivery model converting skilled engineering talent and cloud/AI partner platforms into multi-year enterprise transformation contracts.',
    chokepointTags: ['Client discretionary IT budgets', 'Visa & onshore staffing rules', 'Wage inflation'],
    suppliers: [
      mkSupplier('talent', 'Engineering & Domain Talent Pool', 'Human Capital', 'Software engineers, cloud architects, AI engineers & domain consultants.', 'If wage inflation spikes → Primary drag on quarterly operating margins.', 'Diversified / Commodity', 'hq', 'Primary Cost Base'),
      mkSupplier('cloud', 'Hyperscaler Cloud & AI Platforms', 'Cloud Alliances', 'Cloud infrastructure, GenAI tooling & joint enterprise go-to-market.', 'If partner spend pauses → Slows migration & AI implementation bookings.', 'Dual-Source', 'US', 'Tier-1 Ecosystem'),
      mkSupplier('erp', 'Enterprise ERP & SaaS Ecosystems', 'Software Partners', 'Core ERP, CRM, cybersecurity & data platform licensing ecosystems.', 'If upgrade cycles lengthen → Delays large consulting engagements.', 'Dual-Source', 'EU', 'Core Partner Stack'),
      mkSupplier('subcon', 'Onshore Subcontractors & Flex Staffing', 'Flex Capacity', 'Local client-site specialists bridging visa or rapid ramp needs.', 'If elevated → Temporary margin drag during ramp-up quarters.', 'Diversified / Commodity', 'export', 'Variable Cost'),
      mkSupplier('infra', 'Offices, Broadband & Cybersecurity Stack', 'Operations', 'Global delivery centers, redundant connectivity & SOC compliance tools.', 'If disrupted → Minor impact due to distributed hybrid delivery.', 'Diversified / Commodity', 'hq', 'Operating Base'),
    ],
    customers: [
      mkCustomer('bfsi', 'Banking, Financial Services & Insurance', 'Core Vertical', 'Core banking modernization, payments, risk & regulatory IT.', 'If bank capex tightens → Biggest single-vertical swing in large deals.', 'Diversified / Commodity', 'export', 'Major Vertical'),
      mkCustomer('retail', 'Retail, CPG & Manufacturing Clients', 'Enterprise Vertical', 'ERP modernization, supply-chain analytics & e-commerce engineering.', 'If macro weakens → Softens discretionary project extensions.', 'Diversified / Commodity', 'export', 'Core Vertical'),
      mkCustomer('hi-tech', 'Telecom, Healthcare & Hi-Tech Clients', 'Growth Vertical', 'Cloud-native engineering, R&D outsourcing & AI workflow automation.', 'If AI re-budgets → Shifts mix from legacy support to higher-value build.', 'Diversified / Commodity', 'US', 'Growth Vertical'),
      mkCustomer('dom', 'Domestic Enterprise & Public Sector', 'Domestic Channel', 'Digital infrastructure, sovereign cloud & core modernization deals.', 'If tender cycles slip → Modest variance vs. export annuity book.', 'Diversified / Commodity', 'hq', 'Domestic Mix'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'High', why: 'Typically the largest enterprise IT spending market for global technology services.', policyNote: 'H-1B/work-visa rules and client data-sovereignty clauses affect onsite delivery.', fxNote: 'USD/local-currency moves directly swing operating margins for offshore exporters.', chokepointNote: 'Client discretionary spending freezes delay deal ramp conversions.', mitigation: 'Nearshore delivery hubs, local hiring, and fixed-price outcome-based contracts.' },
      { code: 'EU', severity: 'Moderate', why: 'Major secondary market spanning banking, auto, and industrial IT modernization.', policyNote: 'GDPR and EU AI Act compliance govern enterprise data workflows.', fxNote: 'EUR/GBP swings affect translated revenue.', chokepointNote: 'Slower regional GDP weighs on large-deal renewal pace.', mitigation: 'Multi-year cost-takeout managed-services annuity contracts.' },
    ],
  },

  // 3. Semiconductors & Chip Design
  {
    id: 'semiconductors',
    label: 'Semiconductors & Chip Design',
    strongKeywords: ['semiconductor', 'semiconductors', 'integrated circuit', 'microchip', 'foundry', 'wafer', 'fabless', 'chip', 'lithography'],
    keywords: ['eda', 'asic', 'gpu', 'memory', 'dram', 'nand', 'analog'],
    summaryNote: 'Highly concentrated global supply chain linking leading-node wafer fabrication, advanced packaging, HBM/memory, and lithography tools to OEM/cloud buyers.',
    chokepointTags: ['Leading-node foundry concentration', 'Export controls', 'HBM/OSAT packaging'],
    suppliers: [
      mkSupplier('foundry', 'Leading-Node Wafer Foundries', 'Wafer Fabrication', 'Logic/analog silicon wafers processed on advanced or specialty nodes.', 'If disrupted → Halts end-product silicon shipments globally.', 'Single-Source', 'TW', 'Critical Chokepoint'),
      mkSupplier('mem', 'HBM, DRAM & Specialty Memory Suppliers', 'Memory', 'High-bandwidth or embedded memory cubes paired with compute dies.', 'If tight → Caps unit output and lifts bill-of-materials cost.', 'Dual-Source', 'KR', 'Key Input'),
      mkSupplier('osat', 'OSAT Packaging, Test & Substrates', 'Backend Assembly', 'Advanced packaging (2.5D/3D), ABF substrates & final wafer test.', 'If bottlenecked → Extends shipping lead times across SKUs.', 'Dual-Source', 'TW', 'Packaging Hub'),
      mkSupplier('eda', 'EDA Design Tools & Lithography Ecosystem', 'Design & Equipment', 'Chip design automation software, IP cores & EUV/DUV process tools.', 'If restricted → Slows next-generation node tape-out schedules.', 'Single-Source', 'US', 'IP / Tooling'),
      mkSupplier('chem', 'Ultra-Pure Gases, Photoresists & Wafers', 'Materials', 'Raw silicon wafers, specialty chemicals & extreme-purity gases.', 'If interrupted → Rapidly halts fab yield stability.', 'Dual-Source', 'JP', 'Specialty Inputs'),
    ],
    customers: [
      mkCustomer('cloud', 'Hyperscale Cloud & Data Center Buyers', 'Data Center', 'AI accelerators, server CPUs, networking & storage controllers.', 'If cloud capex cycles cool → Largest cyclical revenue swing.', 'Dual-Source', 'US', 'Growth Engine'),
      mkCustomer('oem', 'PC, Smartphone & Consumer Electronics OEMs', 'Device OEMs', 'SoCs, RF chips, power-management ICs & display drivers.', 'If channel inventory swells → Triggers quarterly restocking volatility.', 'Diversified / Commodity', 'global', 'Volume Channel'),
      mkCustomer('auto-ind', 'Automotive & Industrial Tier-1s', 'Auto / Industrial', 'Microcontrollers, power semiconductors & sensor ICs.', 'If auto build rates soften → Slows long-cycle analog/MCU orders.', 'Diversified / Commodity', 'EU', 'Durable Mix'),
      mkCustomer('dist', 'Global Authorized Distributors', 'Channel Sales', 'Broad-market embedded chips sold into thousands of smaller OEMs.', 'If PMI weakens → Extends inventory digestion periods.', 'Diversified / Commodity', 'global', 'Long-Tail Channel'),
    ],
    primaryExternalCountries: [
      { code: 'TW', severity: 'High', why: 'Global center of advanced logic wafer fabrication and CoWoS packaging.', policyNote: 'Cross-strait geopolitical risk has no rapid near-term capacity substitute.', fxNote: 'Foundry contracts are predominantly USD-denominated.', chokepointNote: 'Extreme geographic concentration in leading-node silicon.', mitigation: 'Multi-region fab diversification (US/Japan/EU) where economically viable.' },
      { code: 'CN', severity: 'High', why: 'Exposed to export-control licensing and major downstream electronics assembly.', policyNote: 'BIS export restrictions can restrict advanced SKU shipments.', fxNote: 'Wholesale pricing largely tracks USD benchmarks.', chokepointNote: 'Compliance redesigns add product-qualification lag.', mitigation: 'Expand hyperscaler, automotive, and allied-market demand.' },
    ],
  },

  // 4. Cloud, Enterprise Software & SaaS
  {
    id: 'cloud-saas',
    label: 'Cloud, Enterprise Software & SaaS',
    strongKeywords: ['saas', 'enterprise software', 'cloud computing', 'software - application', 'software - infrastructure', 'cybersecurity', 'database', 'erp', 'crm'],
    keywords: ['software product', 'devtools', 'analytics software', 'platform software'],
    summaryNote: 'High-gross-margin recurring subscription model running on hyperscaler compute/power and monetized through enterprise seats, usage, and AI attach.',
    chokepointTags: ['Cloud infrastructure costs', 'AI compute intensity', 'Enterprise renewal cycles'],
    suppliers: [
      mkSupplier('cloud', 'Hyperscale Cloud & GPU Infrastructure', 'Hosting / Compute', 'Multi-region compute, storage, database & AI inference clusters.', 'If compute costs climb → Compresses gross margin percentage.', 'Dual-Source', 'US', 'Primary Hosting'),
      mkSupplier('ai-mod', 'Foundation AI Models & API Ecosystem', 'AI Tooling', 'Licensed or open-weight LLM/ML models embedded into SaaS workflows.', 'If pricing shifts → Alters unit economics of AI-powered features.', 'Dual-Source', 'US', 'AI Stack'),
      mkSupplier('eng', 'Software R&D & Security Engineering Talent', 'Human Capital', 'Product engineers, ML researchers & cybersecurity teams.', 'If talent costs spike → Pressures operating margin leverage.', 'Diversified / Commodity', 'hq', 'Primary OpEx'),
      mkSupplier('chan', 'Resellers, Cloud Marketplaces & SI Partners', 'Distribution', 'Global systems integrators & cloud marketplaces aiding enterprise sales.', 'If partner focus shifts → Slows net-new enterprise pipeline.', 'Diversified / Commodity', 'global', 'Go-to-Market'),
      mkSupplier('pay', 'Billing, Identity & Security Infrastructure', 'Operations', 'Global payment rails, SSO/IAM, observability & compliance tooling.', 'If disrupted → Temporary operational or SLA credit exposure.', 'Diversified / Commodity', 'global', 'Core Ops'),
    ],
    customers: [
      mkCustomer('ent', 'Global Enterprise Accounts', 'Enterprise', 'Multi-year seat licenses, usage tiers, AI copilots & enterprise SLAs.', 'If CFOs tighten software spend → Moderates net dollar retention (NDR).', 'Diversified / Commodity', 'global', 'Core ARR'),
      mkCustomer('mid', 'Mid-Market & SMB Subscribers', 'SMB', 'Self-serve & inside-sales cloud subscriptions across workflows.', 'If macro slows → Higher churn sensitivity vs. sticky enterprise tiers.', 'Diversified / Commodity', 'hq', 'Volume ARR'),
      mkCustomer('pub', 'Public Sector & Regulated Industries', 'Regulated', 'Compliant sovereign-cloud software for banks, healthcare & government.', 'If procurement cycles lengthen → Shifts large-deal closing quarters.', 'Dual-Source', 'hq', 'Sticky Segment'),
      mkCustomer('intl', 'International Direct & Marketplace Buyers', 'Exports', 'Localized currency subscriptions across Americas, EMEA & APAC.', 'If USD strengthens → Creates FX translation headwind on ARR.', 'Diversified / Commodity', 'export', 'Global Expansion'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Dominant enterprise software spending market and cloud infrastructure base.', policyNote: 'Data privacy, federal security mandates, and antitrust oversight.', fxNote: 'Strong USD impacts translated international subscription growth.', chokepointNote: 'Data-center power constraints affect AI GPU hosting availability.', mitigation: 'Multi-cloud portability and annual/multi-year prepaid enterprise contracts.' },
      { code: 'EU', severity: 'Moderate', why: 'Strict data residency and AI governance across European enterprise buyers.', policyNote: 'GDPR, EU Data Boundary, and EU AI Act compliance requirements.', fxNote: 'EUR/GBP FX hedging smooths quarterly billing variance.', chokepointNote: 'Local sovereign-cloud deployment mandates.', mitigation: 'Regionalized European data hosting and local compliance certifications.' },
    ],
  },

  // 5. Digital Ads, Internet & Platforms
  {
    id: 'digital-internet',
    label: 'Digital Ads, Internet & Platforms',
    strongKeywords: ['internet content', 'digital advertising', 'social media', 'search engine', 'online marketplace', 'internet', 'consumer tech platform'],
    keywords: ['advertising', 'classifieds', 'travel portal', 'food delivery', 'quick commerce', 'adtech'],
    summaryNote: 'Two-sided digital network converting user attention, traffic acquisition, and cloud compute into high-margin advertising, take-rate commissions, and subscriptions.',
    chokepointTags: ['Antitrust / platform regulation', 'Traffic acquisition costs', 'Ad cyclicality'],
    suppliers: [
      mkSupplier('dc', 'Data Centers, Custom Silicon & GPUs', 'Compute Infra', 'Cloud servers, AI recommendation chips & grid electricity.', 'If AI capex surges → Lifts depreciation & energy expense.', 'Dual-Source', 'US', 'Infra Backbone'),
      mkSupplier('tac', 'OS, Browser & Distribution Partners', 'Traffic / TAC', 'App-store gateways, mobile OEM placements & carrier bundles.', 'If gateway rules change → Shifts customer acquisition costs (CAC).', 'Dual-Source', 'global', 'Distribution'),
      mkSupplier('creat', 'Content Creators, Publishers & Merchants', 'Supply Ecosystem', 'User-generated video, journalism, listings & partner inventory.', 'If creator share rises → Pressures net ad/commission take-rates.', 'Diversified / Commodity', 'global', 'Network Supply'),
      mkSupplier('pay', 'Payment Processors & Fraud Prevention', 'Payments', 'Card/UPI gateways, KYC screening & chargeback protection.', 'If fee norms change → Alters unit transaction economics.', 'Diversified / Commodity', 'hq', 'Payment Rails'),
      mkSupplier('eng', 'AI, Product & Trust/Safety Teams', 'Talent', 'Engineers moderating platforms and improving ad-targeting ROI.', 'If compliance expands → Adds recurring trust/safety OpEx.', 'Diversified / Commodity', 'hq', 'Core OpEx'),
    ],
    customers: [
      mkCustomer('ads', 'Performance & Brand Advertisers', 'Ad Revenue', 'Search, video, display & retail-media ad placements.', 'If consumer macro slows → First marketing budgets paused.', 'Diversified / Commodity', 'hq', 'Core Revenue'),
      mkCustomer('smb', 'Local SMBs & Self-Serve Merchants', 'Long-Tail Ads', 'Automated ad campaigns & marketplace visibility boosts.', 'If SME credit tightens → Moderates auction bid intensity.', 'Diversified / Commodity', 'global', 'Broad Base'),
      mkCustomer('sub', 'Paid Subscribers & Premium Members', 'Subscriptions', 'Ad-free tiers, cloud storage, memberships & digital passes.', 'If churn stays low → Smooths cyclical digital advertising swings.', 'Diversified / Commodity', 'global', 'Recurring Mix'),
      mkCustomer('api', 'Enterprise Cloud, API & Data Clients', 'Platform B2B', 'Developer APIs, analytics tools & enterprise advertising stacks.', 'If enterprise spend grows → Diversifies monetization beyond ads.', 'Diversified / Commodity', 'export', 'B2B Channel'),
    ],
    primaryExternalCountries: [
      { code: 'EU', severity: 'Moderate', why: 'Major regulatory pace-setter for digital marketplaces, privacy, and AI.', policyNote: 'DMA, DSA, and GDPR consent rules reshape ad targeting and fee models.', fxNote: 'EUR/GBP ad spend fluctuates against reporting currency.', chokepointNote: 'Fines or mandatory interoperability changes.', mitigation: 'First-party data models, contextual AI ads, and subscription diversification.' },
    ],
  },

  // 6. Banking (Private & PSU)
  {
    id: 'banking',
    label: 'Banking',
    strongKeywords: ['public sector bank', 'private sector bank', 'commercial bank', 'regional bank', 'banks', 'banking', 'universal bank'],
    keywords: ['bank', 'lending', 'deposits', 'savings bank', 'money center'],
    summaryNote: 'Balance-sheet intermediary turning stable low-cost retail/CASA deposits and wholesale funding into diversified retail, SME, and corporate credit portfolios.',
    chokepointTags: ['Deposit mobilization cost', 'Credit cycle / NPAs', 'Central bank rate policy'],
    suppliers: [
      mkSupplier('casa', 'Retail Savings & Current Account Depositors', 'Core Funding', 'Low-cost CASA deposits powering net interest margin (NIM) advantage.', 'If deposit competition intensifies → Raises funding cost & compresses NIM.', 'Diversified / Commodity', 'hq', 'Core Liability'),
      mkSupplier('td', 'Term Deposits & Wholesale CD/Bond Markets', 'Term Funding', 'Fixed-rate retail deposits, certificates of deposit & tier-1/2 bonds.', 'If rates stay higher → Reprices term liabilities faster than fixed loans.', 'Diversified / Commodity', 'hq', 'Rate-Sensitive'),
      mkSupplier('tech', 'Core Banking Software, Cloud & Payment Rails', 'Tech Stack', 'Core ledger vendors, ATM/UPI/card switches, bureaus & cybersecurity.', 'If outages occur → Triggers regulatory penalties and brand friction.', 'Dual-Source', 'global', 'IT Backbone'),
      mkSupplier('reg', 'Central Bank Liquidity & Deposit Insurance', 'System Liquidity', 'Repo/discount window facilities, clearing houses & sovereign backstops.', 'If liquidity tightens → Elevates marginal interbank borrowing rates.', 'Single-Source', 'hq', 'System Anchor'),
      mkSupplier('dist', 'Branch Network, DSAs & Digital Sourcing', 'Origination', 'Physical branches, corporate RM teams & fintech co-lending funnels.', 'If OpEx climbs → Raises cost-to-income ratio during expansion.', 'Diversified / Commodity', 'hq', 'Distribution'),
    ],
    customers: [
      mkCustomer('ret', 'Retail Borrowers (Home, Auto, Personal, Cards)', 'Retail Book', 'Mortgages, vehicle loans, credit cards & wealth/cross-sell products.', 'If unsecured stress rises → Increases quarterly credit-cost provisions.', 'Diversified / Commodity', 'hq', 'Granular Book'),
      mkCustomer('sme', 'SME, MSME & Commercial Banking', 'Business Book', 'Working-capital lines, trade finance, cash management & term loans.', 'If industrial growth cools → Slows fee income and utilization rates.', 'Diversified / Commodity', 'hq', 'Yield Driver'),
      mkCustomer('corp', 'Large Corporate & Treasury Clients', 'Wholesale Book', 'Project finance, syndicated loans, FX hedging & bond underwriting.', 'If capex recovers → Drives corporate loan growth and fee velocity.', 'Diversified / Commodity', 'hq', 'Wholesale Mix'),
      mkCustomer('wm', 'Wealth, Bancassurance & Fee Clients', 'Fee Income', 'Distribution commissions on funds, insurance, cards & FX flows.', 'If markets cool → Softens non-interest fee income tailwinds.', 'Diversified / Commodity', 'hq', 'Fee Engine'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'US Treasury yields and Fed policy influence global funding rates and FII bank flows.', policyNote: 'Basel III/capital adequacy harmonization and cross-border AML rules.', fxNote: 'Impacts trade-finance books and overseas USD bond issuances.', chokepointNote: 'Global dollar liquidity tightening affects wholesale borrowing spreads.', mitigation: 'Strong domestic deposit franchise, LCR buffers, and conservative underwriting.' },
    ],
  },

  // 7. NBFC & Specialty Financials
  {
    id: 'nbfc-financials',
    label: 'NBFC & Specialty Lending',
    strongKeywords: ['nbfc', 'non banking financial', 'housing finance', 'microfinance', 'consumer finance', 'vehicle finance', 'gold loan', 'credit services', 'financial services', 'fintech lender'],
    keywords: ['mortgage', 'leasing', 'factoring', 'securitization', 'hfc', 'mfi'],
    summaryNote: 'Wholesale-funded specialty lender lacking low-cost savings deposits—profitability hinges on credit rating spreads, ALM duration matching, and tight collection efficiency.',
    chokepointTags: ['Wholesale funding spreads', 'Asset-liability mismatch', 'Unsecured/rural asset quality'],
    suppliers: [
      mkSupplier('banks', 'Commercial Bank Term Loans & Lines', 'Bank Funding', 'Floating-rate term loans, cash-credit lines & co-lending lines.', 'If risk weights rise → Increases bank borrowing rates and caps growth.', 'Dual-Source', 'hq', 'Core Funding'),
      mkSupplier('bond', 'Debt Capital Markets (NCDs / CPs / Bonds)', 'Market Funding', 'Domestic debentures, commercial paper & external ECB bond issuances.', 'If credit spreads widen → Compresses net interest spreads rapidly.', 'Diversified / Commodity', 'hq', 'Rate-Sensitive'),
      mkSupplier('sec', 'Securitization & Direct Assignment Buyers', 'Off-Book Funding', 'Pool buyouts by banks/insurers freeing regulatory capital.', 'If appetite slows → Tightens liquidity during peak disbursement cycles.', 'Diversified / Commodity', 'hq', 'Liquidity Valve'),
      mkSupplier('bureau', 'Credit Bureaus, KYC & FinTech Tech Stack', 'Underwriting', 'Scoring APIs, account aggregators, digital LOS/LMS & collections tools.', 'If disrupted → Slows real-time underwriting and fraud checks.', 'Dual-Source', 'hq', 'Tech Enabler'),
      mkSupplier('dsa', 'Dealers, DSAs & Field Collection Networks', 'Origination', 'Auto/consumer dealers, loan agents & feet-on-street recovery teams.', 'If dealer payouts rise → Raises customer acquisition costs.', 'Diversified / Commodity', 'hq', 'Channel Base'),
    ],
    customers: [
      mkCustomer('cons', 'Consumer & Retail Credit Borrowers', 'Retail Lending', 'Consumer durables, personal loans, gold loans & credit lines.', 'If household leverage rises → Elevates early-bucket delinquency/credit costs.', 'Diversified / Commodity', 'hq', 'High-Yield Book'),
      mkCustomer('home', 'Affordable Housing & Mortgage Borrowers', 'Secured Book', 'Home loans and loan-against-property (LAP) backed by collateral.', 'If property prices hold → Anchors lower-loss secured lending base.', 'Diversified / Commodity', 'hq', 'Secured Anchor'),
      mkCustomer('auto', 'Vehicle, Tractor & Equipment Borrowers', 'Asset-Backed', '2W/PV/CV financing, construction equipment & rural agri credit.', 'If monsoon/freight softens → Shifts rural collection efficiency.', 'Diversified / Commodity', 'hq', 'Cyclical Mix'),
      mkCustomer('sme', 'MSME & Microfinance Borrowers', 'Unsecured / SME', 'Small-ticket business loans, working capital & JLG microcredit.', 'If local stress hits → Fastest swing factor in ROE and Stage-3 assets.', 'Diversified / Commodity', 'hq', 'Yield Driver'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Global rate benchmarks affect ECB/USD bond costs and foreign institutional equity flows.', policyNote: 'Domestic central bank NBFC risk-weight and liquidity regulations dominate.', fxNote: 'Cross-border borrowings require full principal & coupon hedging.', chokepointNote: 'Bond market liquidity squeezes test ALM maturity buffers.', mitigation: 'Diversified funding mix, matched duration buckets, and high capital adequacy.' },
    ],
  },

  // 8. Insurance
  {
    id: 'insurance',
    label: 'Insurance',
    strongKeywords: ['life insurance', 'general insurance', 'health insurance', 'reinsurance', 'insurance', 'insurer', 'assurance'],
    keywords: ['underwriting', 'annuity', 'policyholder', 'bancassurance'],
    summaryNote: 'Risk-pooling franchise turning policyholder premiums into float invested across sovereign/corporate bonds and equities, backed by global reinsurance treaties.',
    chokepointTags: ['Claims / catastrophe inflation', 'Reinsurance pricing', 'Yield-curve shifts'],
    suppliers: [
      mkSupplier('reins', 'Global Reinsurers & Treaty Markets', 'Reinsurance', 'Quota-share, excess-of-loss & catastrophe reinsurance protection.', 'If reinsurance hardens → Raises net risk retention or cuts margins.', 'Dual-Source', 'EU', 'Capital Buffer'),
      mkSupplier('dist', 'Banks, Agents & Digital Brokers', 'Distribution', 'Bancassurance partners, individual agents & online aggregators.', 'If commission rules shift → Directly alters distribution cost & VNB.', 'Dual-Source', 'hq', 'Acquisition Base'),
      mkSupplier('hosp', 'Hospitals, Garages & TPA Claims Networks', 'Claims Ecosystem', 'Cashless medical providers, auto repair networks & claims surveyors.', 'If medical/repair inflation spikes → Lifts combined claims ratio.', 'Diversified / Commodity', 'hq', 'Cost Driver'),
      mkSupplier('inv', 'Sovereign/Corp Bond & Equity Markets', 'Asset Markets', 'Fixed-income duration assets matching long-term policyholder liabilities.', 'If yields drop sharply → Lowers reinvestment yield on new float.', 'Diversified / Commodity', 'hq', 'Investment Pool'),
      mkSupplier('act', 'Actuarial, Core Policy & Fraud Tech', 'Operations', 'Policy administration, underwriting engines & claims analytics.', 'If lagging → Increases underwriting leakage and expense ratio.', 'Dual-Source', 'global', 'Core Platform'),
    ],
    customers: [
      mkCustomer('ind', 'Retail Protection, Health & Savings Buyers', 'Retail Policies', 'Term life, ULIP/par savings, health cover & motor/home policies.', 'If household awareness rises → Drives compounding premium growth.', 'Diversified / Commodity', 'hq', 'Core Franchise'),
      mkCustomer('grp', 'Corporate Group Health & Commercial Lines', 'Group / B2B', 'Employee medical, property, fire, marine & cyber liability cover.', 'If pricing competition flares → Pressures group segment loss ratios.', 'Diversified / Commodity', 'hq', 'Volume Line'),
      mkCustomer('ann', 'Retirees & Annuity / Pension Holders', 'Retirement', 'Long-duration guaranteed income & pension accumulation products.', 'If bond yields fluctuate → Requires disciplined ALM hedging.', 'Diversified / Commodity', 'hq', 'Long-Tail Mix'),
    ],
    primaryExternalCountries: [
      { code: 'EU', severity: 'Moderate', why: 'Major global reinsurance capacity is anchored in European hubs.', policyNote: 'Global catastrophe renewal pricing shapes domestic term/property rates.', fxNote: 'Cross-border reinsurance settlements involve EUR/USD exposures.', chokepointNote: 'Hard catastrophe cycles tighten treaty capacity.', mitigation: 'Conservative underwriting, diversified distribution, and high solvency ratios.' },
    ],
  },

  // 9. Capital Markets & Broking
  {
    id: 'capital-markets',
    label: 'Capital Markets & Broking',
    strongKeywords: ['stockbroking', 'brokerage', 'asset management', 'mutual fund', 'exchange', 'depository', 'wealth management', 'capital markets', 'investment banking', 'custodian', 'ratings'],
    keywords: ['amc', 'broking', 'rta', 'clearing', 'advisory', 'merchant banking'],
    summaryNote: 'Market-volume-linked fee and float business whose operating leverage scales rapidly with retail participation, AUM inflows, and derivatives/IPO activity.',
    chokepointTags: ['Market turnover cyclicality', 'Regulatory fee/F&O rules', 'Cyber/uptime SLAs'],
    suppliers: [
      mkSupplier('exch', 'Stock Exchanges, Depositories & Clearing', 'Market Infra', 'Trade execution venues, clearing corporations & settlement rails.', 'If exchange fees/rules change → Immediately impacts per-order economics.', 'Single-Source', 'hq', 'Core Rail'),
      mkSupplier('data', 'Market Data Feeds & Fintech Cloud Stack', 'Tech & Data', 'Low-latency tick feeds, KYC APIs, mobile trading infra & security.', 'If outages strike → Immediate regulatory and customer-churn risk.', 'Dual-Source', 'global', 'Mission-Critical'),
      mkSupplier('dist', 'IFAs, RIAs, Banks & Digital Affiliates', 'Distribution', 'Third-party wealth distributors and digital acquisition funnels.', 'If trail payouts rise → Compresses net fee realization on AUM.', 'Diversified / Commodity', 'hq', 'Growth Funnel'),
      mkSupplier('bank', 'Margin-Funding & Settlement Banks', 'Funding', 'Working-capital lines backing MTF/margin books and client payouts.', 'If rates rise → Trims net spread on margin lending books.', 'Dual-Source', 'hq', 'Liquidity Base'),
    ],
    customers: [
      mkCustomer('ret', 'Retail Traders & SIP/Wealth Investors', 'Retail Base', 'Equities, F&O, mutual funds, advisory & margin funding.', 'If equity volumes dip → Directly moderates brokerage & fee growth.', 'Diversified / Commodity', 'hq', 'Core Volume'),
      mkCustomer('inst', 'Domestic & Foreign Institutional Clients', 'Institutional', 'Block execution, research, custody, PMS/AIF & primary placements.', 'If FII/DII flows slow → Softens institutional commissions & IB deals.', 'Diversified / Commodity', 'global', 'High-Ticket'),
      mkCustomer('corp', 'Corporate Issuers (IPO / Debt / Advisory)', 'Primary Markets', 'Equity/bond capital raising, M&A advisory & credit ratings.', 'If primary windows close → Delays cyclical investment banking fees.', 'Diversified / Commodity', 'hq', 'Cyclical Upside'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Global risk sentiment and US yields drive cross-border institutional flows and equity multiples.', policyNote: 'Domestic securities regulator (SEBI/SEC) rules on F&O, TER, and rebates drive margins.', fxNote: 'Impacts offshore funds and foreign institutional allocation.', chokepointNote: 'Sudden volatility spikes test clearing margins & platform uptime.', mitigation: 'Shift mix from transaction broking toward recurring trail AUM and wealth advisory.' },
    ],
  },

  // 10. Auto OEMs
  {
    id: 'auto-oem',
    label: 'Auto OEMs',
    strongKeywords: ['passenger cars', 'commercial vehicles', 'two wheelers', 'three wheelers', 'tractors', 'automobiles', 'auto manufacturers', 'auto oem'],
    keywords: ['suv', 'truck', 'motorcycle', 'scooter', 'automotive oem'],
    summaryNote: 'Assembly-centric vehicle manufacturer coordinating hundreds of Tier-1/Tier-2 parts suppliers, steel/aluminum inputs, semiconductor ECUs, and franchised dealers.',
    chokepointTags: ['Auto semiconductor ECUs', 'Metal/rubber inflation', 'Emission & EV transition'],
    suppliers: [
      mkSupplier('tier1', 'Tier-1 Powertrain, Chassis & Interiors', 'Auto Components', 'Transmissions, axles, braking, seating, lighting & wiring harnesses.', 'If one critical part stalls → Halts entire vehicle final assembly line.', 'Single-Source', 'hq', 'Core Assembly'),
      mkSupplier('steel', 'Automotive Steel, Aluminum & Plastics', 'Metals / Materials', 'Cold-rolled steel coils, castings, aluminum alloys & engineering resins.', 'If commodity prices jump → Compresses per-vehicle gross margin.', 'Diversified / Commodity', 'hq', 'BOM Cost Driver'),
      mkSupplier('semi', 'Automotive Semiconductors & ECUs', 'Electronics', 'Powertrain MCUs, ADAS sensors, infotainment & BMS silicon.', 'If constrained → Traps high-margin trim variants waiting at plants.', 'Dual-Source', 'TW', 'Chokepoint Chip'),
      mkSupplier('tyre', 'Tyres, Glass & Rubber Suppliers', 'Consumables', 'OEM-fitment tyres, laminated windshields & sealing elastomers.', 'If natural rubber rises → Nudges BOM costs higher.', 'Dual-Source', 'hq', 'Standard Input'),
      mkSupplier('ev', 'EV Battery Packs & E-Drives (Transition)', 'Electrification', 'Lithium-ion cells/packs, traction motors & power electronics.', 'If battery tariffs/supply shift → Alters EV breakeven timeline.', 'Dual-Source', 'CN', 'Transition Input'),
    ],
    customers: [
      mkCustomer('dlr', 'Domestic Dealer Network & Retail Buyers', 'Domestic Retail', 'Passenger, commercial, or two-wheeler vehicles sold via dealers.', 'If rates or consumer sentiment soften → Builds dealer inventory discounts.', 'Diversified / Commodity', 'hq', 'Core Volume'),
      mkCustomer('exp', 'Export Markets (LatAm, Africa, EU, ASEAN)', 'Exports', 'Completely built/knocked-down (CBU/CKD) export units.', 'If EM FX weakens → Pressures export order conversion.', 'Diversified / Commodity', 'export', 'Margin Accretive'),
      mkCustomer('fleet', 'Corporate Fleets, Ride-Hailing & Gov Tenders', 'Institutional', 'Bulk utility, EV fleet & commercial transport orders.', 'If replacement cycles stretch → Slows fleet order intake.', 'Diversified / Commodity', 'hq', 'Bulk Channel'),
      mkCustomer('parts', 'Aftermarket Spare Parts & Service', 'Aftermarket', 'High-margin genuine replacement parts & connected-car services.', 'If installed parc grows → Stabilizes margins in down-cycles.', 'Diversified / Commodity', 'hq', 'Margin Buffer'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major source of EV cells, rare-earth magnets, and select sub-components.', policyNote: 'Import duties and localization mandates shape sourcing costs.', fxNote: 'CNY/USD pricing impacts landed EV BOM.', chokepointNote: 'Rare-earth magnet & cell-chemistry concentration.', mitigation: 'Multi-sourcing Tier-1 vendors and expanding domestic EV powertrain localization.' },
      { code: 'TW', severity: 'Moderate', why: 'Key fabrication hub for automotive microcontrollers and ADAS silicon.', policyNote: 'Global semiconductor export and trade monitoring.', fxNote: 'USD-indexed chip contracts.', chokepointNote: 'Long automotive safety re-qualification cycles.', mitigation: 'Dual-source MCU qualification and strategic safety-stock buffers.' },
    ],
  },

  // 11. Auto Ancillaries & Components
  {
    id: 'auto-ancillaries',
    label: 'Auto Ancillaries & Components',
    strongKeywords: ['auto components', 'auto parts', 'auto ancillar', 'tyres', 'tires', 'forgings', 'castings', 'bearings', 'fasteners', 'wiring harness'],
    keywords: ['sheet metal', 'braking', 'seating', 'clutch', 'exhaust', 'shock absorber'],
    summaryNote: 'B2B precision manufacturing supplier tightly linked to domestic and global OEM build schedules, commodity pass-through clauses, and aftermarket replacement demand.',
    chokepointTags: ['OEM customer concentration', 'ICE-to-EV obsolescence', 'Steel/rubber/resin lag'],
    suppliers: [
      mkSupplier('metal', 'Special Steel, Aluminum & Alloy Ingots', 'Raw Materials', 'Forging-grade steel bars, aluminum billets, copper & zinc.', 'If prices swing → Pass-through clauses typically lag 1–2 quarters.', 'Diversified / Commodity', 'hq', 'Primary BOM'),
      mkSupplier('rub', 'Natural/Synthetic Rubber & Carbon Black', 'Elastomers / Chem', 'Rubber compounds, polymers, paints & engineering plastics.', 'If crude/rubber jumps → Pressures tyre & hose gross margins.', 'Diversified / Commodity', 'global', 'Key Feedstock'),
      mkSupplier('elec', 'Embedded Sensors, PCBs & Connectors', 'Electronics', 'Electronic modules, micro-switches & harness connectors.', 'If delayed → Paces higher-value EV/ADAS component lines.', 'Dual-Source', 'CN', 'Tech Input'),
      mkSupplier('cap', 'CNC Tooling, Presses & Automation Gear', 'Capex Equipment', 'Precision dies, robotics, forging presses & foundry equipment.', 'If lead times extend → Delays new platform ramp-ups.', 'Dual-Source', 'DE', 'Plant Capex'),
    ],
    customers: [
      mkCustomer('dom-oem', 'Domestic Auto OEMs (PV / 2W / CV / Tractor)', 'OEM Channel', 'Just-in-time production-line components under multi-year nominations.', 'If top OEMs cut build rates → Direct volume & operating-leverage hit.', 'Dual-Source', 'hq', 'Core Channel'),
      mkCustomer('exp-oem', 'Global Tier-1s & Overseas OEMs', 'Exports', 'Exported forgings, drivelines, EV parts & lighting assemblies.', 'If US/EU auto cycle weakens → Softens higher-margin export share.', 'Dual-Source', 'export', 'Export Growth'),
      mkCustomer('aft', 'Independent Aftermarket & Replacement', 'Replacement', 'Brakes, filters, bearings, tyres & wear-and-tear consumables.', 'If new car sales slow → Cushions earnings with higher margins.', 'Diversified / Commodity', 'hq', 'Counter-Cyclical'),
    ],
    primaryExternalCountries: [
      { code: 'EU', severity: 'Moderate', why: 'Major export destination for precision castings, forgings, and EV assemblies.', policyNote: 'CBAM carbon border taxes and Euro-7 emissions standards.', fxNote: 'EUR fluctuations affect translated export margins.', chokepointNote: 'Maritime transit volatility on EU-bound JIT shipments.', mitigation: 'Local warehousing, EV-agnostic part mix, and growing aftermarket share.' },
    ],
  },

  // 12. EV, Batteries & Charging
  {
    id: 'ev-batteries',
    label: 'EV, Batteries & Charging',
    strongKeywords: ['battery', 'batteries', 'electric vehicle', 'ev charging', 'lithium', 'energy storage', 'cell manufacturing'],
    keywords: ['lfp', 'nmc', 'bess', 'gigafactory', 'cathode', 'anode', 'charging'],
    summaryNote: 'Capital-intensive clean-mobility supply chain spanning critical battery minerals, cathode/anode refining, cell gigafactories, and EV/grid-storage customers.',
    chokepointTags: ['Lithium/cathode refining', 'Cell chemistry shifts', 'Tariffs & EV subsidies'],
    suppliers: [
      mkSupplier('min', 'Lithium, Nickel, Cobalt & Graphite Miners', 'Critical Minerals', 'Spodumene, lithium carbonate/hydroxide, nickel sulfate & flake graphite.', 'If mineral prices spike → Directly swings pack cost per kWh.', 'Dual-Source', 'AU', 'Primary Mineral'),
      mkSupplier('cam', 'Cathode, Anode, Separator & Electrolyte', 'Cell Materials', 'LFP/NCM cathode active material, coated anodes & separators.', 'If export-restricted → Bottlenecks cell plant ramp utilization.', 'Single-Source', 'CN', 'Chokepoint Layer'),
      mkSupplier('semi', 'Power Electronics (SiC / IGBT) & BMS Chips', 'Electronics', 'Silicon-carbide inverters, gate drivers & battery-management ICs.', 'If tight → Delays charger and drivetrain module deliveries.', 'Dual-Source', 'US', 'Power Silicon'),
      mkSupplier('eq', 'Gigafactory Coating & Cell Assembly Lines', 'Equipment', 'Electrode coating, winding/stacking & formation testing lines.', 'If delayed → Pushes back commercial cell SOP timelines.', 'Dual-Source', 'CN', 'Capex Tooling'),
    ],
    customers: [
      mkCustomer('ev-oem', 'Passenger, 2W/3W & Commercial EV OEMs', 'Mobility OEMs', 'Traction battery packs, modules & integrated EV powertrains.', 'If EV subsidies fade → Moderates short-term unit volume growth.', 'Dual-Source', 'hq', 'Primary Demand'),
      mkCustomer('grid', 'Utilities & AI Data-Center Grid Storage', 'BESS / Grid', 'Containerized utility-scale storage smoothing solar/wind peaks.', 'If grid storage booms → Offsets cyclical EV demand swings.', 'Diversified / Commodity', 'global', 'Growth Pillar'),
      mkCustomer('chg', 'Charging Networks & Commercial Fleets', 'Infrastructure', 'DC fast chargers, swap stations & depot electrification.', 'If utilization climbs → Adds recurring software & energy fees.', 'Diversified / Commodity', 'hq', 'Ecosystem Line'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'Dominates global refining of lithium hydroxide, LFP cathodes, graphite anodes, and cell equipment.', policyNote: 'Import tariffs and foreign-entity-of-concern rules affect eligibility for subsidies.', fxNote: 'CNY/USD moves affect landed material costs.', chokepointNote: 'Highest upstream concentration across modern clean-tech manufacturing.', mitigation: 'Backward integration, chemistry flexibility (LFP/sodium-ion), and FTA mineral sourcing.' },
      { code: 'AU', severity: 'Low', why: 'Major allied global exporter of lithium spodumene and nickel feedstock.', policyNote: 'Stable mining and export frameworks.', fxNote: 'USD-linked commodity pricing.', chokepointNote: 'Long project-permitting cycles for new mines.', mitigation: 'Multi-year offtake contracts and battery recycling loops.' },
    ],
  },

  // 13. Pharma Formulations
  {
    id: 'pharma-formulations',
    label: 'Pharma Formulations',
    strongKeywords: ['pharmaceuticals', 'pharma', 'formulations', 'generics', 'biotechnology', 'biotech', 'drug manufacturers', 'specialty pharma'],
    keywords: ['medicines', 'therapeutics', 'biosimilar', 'injectables', 'vaccines', 'anda'],
    summaryNote: 'Regulated finished-dosage drug maker turning upstream APIs/excipients and sterile packaging into branded domestic therapies and regulated-market generics/specialty drugs.',
    chokepointTags: ['FDA / regulatory inspections', 'API import reliance', 'US generic price erosion'],
    suppliers: [
      mkSupplier('api', 'Bulk Drugs / API & KSM Suppliers', 'Active Ingredients', 'Active pharmaceutical ingredients & key starting materials (KSMs).', 'If disrupted or cost jumps → Immediately squeezes gross margin on mature SKUs.', 'Dual-Source', 'CN', 'Core Feedstock'),
      mkSupplier('exc', 'Excipients, Enzymes & Biologics Media', 'Chemicals / Bio', 'Binders, solvents, cell-culture media & specialty reagents.', 'If scarce → Delays sterile/biologics batch releases.', 'Dual-Source', 'EU', 'Quality Input'),
      mkSupplier('pkg', 'Sterile Vials, Pre-Filled Syringes & Blisters', 'Packaging', 'Glass vials, aluminum foil, stoppers & tamper-proof cartons.', 'If non-compliant → Triggers batch recalls or dispatch delays.', 'Diversified / Commodity', 'hq', 'Compliance Input'),
      mkSupplier('cro', 'CRO / Clinical Trial & Bioequivalence Labs', 'R&D Services', 'Bioequivalence studies, Phase I–III trials & dossier filings.', 'If delayed → Pushes out high-margin ANDA/new-drug launch windows.', 'Dual-Source', 'global', 'Pipeline Enabler'),
    ],
    customers: [
      mkCustomer('dom', 'Domestic Branded Prescriptions & Pharmacies', 'Domestic Branded', 'Chronic/acute branded medicines sold via doctors, hospitals & trade.', 'If doctor reach holds → Anchors high-margin, steady cash generation.', 'Diversified / Commodity', 'hq', 'Margin Anchor'),
      mkCustomer('us', 'Regulated Export Markets (US / EU Distributors)', 'Regulated Exports', 'Generics, complex injectables, biosimilars & specialty drugs.', 'If FDA alerts or price erosion hit → Biggest earnings volatility driver.', 'Dual-Source', 'US', 'Export Engine'),
      mkCustomer('em', 'Emerging Markets & Institutional Tenders', 'RoW / Tenders', 'Branded generics across Africa, LatAm, Asia & global health tenders.', 'If tender cycles delay → Modest volume swing with FX risk.', 'Diversified / Commodity', 'export', 'RoW Mix'),
      mkCustomer('hosp', 'Hospital Systems & Specialty Clinics', 'Institutional', 'Oncology, critical care, anesthesia & hospital injectables.', 'If tender pricing tightens → Pressures institutional realizations.', 'Diversified / Commodity', 'hq', 'Specialty Channel'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major global source of fermentation intermediates and key starting materials (KSMs).', policyNote: 'Environmental shutdowns and import tariff/supply-security reviews.', fxNote: 'USD-invoiced KSM contracts exposed to FX swings.', chokepointNote: 'Single-region concentration in select antibiotic/fermentation precursors.', mitigation: 'Backward integration into captive APIs and PLI-incentivized domestic KSM lines.' },
      { code: 'US', severity: 'High', why: 'Primary regulated export profit pool governed by FDA inspections and PBMs/distributors.', policyNote: 'USFDA plant compliance (OAI/warning letters) & potential drug tariff reviews.', fxNote: 'USD export revenues benefit from local currency depreciation.', chokepointNote: 'High buyer consolidation among top-3 US drug wholesalers.', mitigation: 'Diversify into specialty drugs, biosimilars, and chronic domestic brands.' },
    ],
  },

  // 14. Pharma API & CDMO/CRAMS
  {
    id: 'pharma-api',
    label: 'Pharma API & CDMO',
    strongKeywords: ['api', 'bulk drug', 'crams', 'cdmo', 'contract manufacturing', 'contract research', 'active pharmaceutical'],
    keywords: ['intermediates', 'synthesis', 'peptides', 'chemistry services'],
    summaryNote: 'Upstream chemical synthesis and contract-manufacturing partner supplying intermediates, APIs, and custom molecule capacity to global innovator and generic pharma firms.',
    chokepointTags: ['Environmental/cGMP compliance', 'Solvent/KSM volatility', 'Client molecule attrition'],
    suppliers: [
      mkSupplier('ksm', 'Key Starting Materials (KSMs) & Intermediates', 'Feedstocks', 'Base petrochemical & fermentation chemical intermediates.', 'If Chinese KSM spikes → Compresses short-term API contribution margins.', 'Dual-Source', 'CN', 'Primary Feed'),
      mkSupplier('solv', 'Specialty Solvents, Catalysts & Reagents', 'Chemistry Inputs', 'Palladium/metal catalysts, chiral reagents & industrial solvents.', 'If volatile → Alters batch-level manufacturing cost.', 'Diversified / Commodity', 'global', 'Process Input'),
      mkSupplier('eng', 'Glass-Lined Reactors & Cleanroom Systems', 'Equipment', 'API reactors, centrifuges, dryers & zero-liquid-discharge (ZLD) plants.', 'If capex delays → Defers commercial contract ramp timelines.', 'Dual-Source', 'EU', 'Plant Capex'),
      mkSupplier('pwr', 'Industrial Utilities, Steam & Effluent Systems', 'Utilities', 'Continuous power, cooling water & regulatory effluent treatment.', 'If disrupted → Halts multi-step temperature-sensitive synthesis batches.', 'Single-Source', 'hq', 'Site Utility'),
    ],
    customers: [
      mkCustomer('innov', 'Global Innovator Pharma & Biotech (CDMO)', 'Custom Synthesis', 'Clinical-to-commercial exclusive APIs, peptides & HPAPIs.', 'If client Phase III fails → Leaves newly built reactor capacity underutilized.', 'Dual-Source', 'US', 'High-Margin Line'),
      mkCustomer('gen', 'Generic Formulation Companies (Catalog APIs)', 'Merchant APIs', 'High-volume commodity & niche off-patent APIs.', 'If oversupply persists → Compresses selling prices and capacity turns.', 'Diversified / Commodity', 'global', 'Volume Base'),
      mkCustomer('dom', 'Domestic Finished-Dose Manufacturers', 'Domestic B2B', 'Bulk drugs feeding local branded and export formulation plants.', 'If export orders recover → Drives steady utilization rebound.', 'Diversified / Commodity', 'hq', 'Anchor Base'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Both primary KSM supplier and global price-setting competitor in commodity APIs.', policyNote: 'Capacity dumping or supply curbs rapidly shift global API spreads.', fxNote: 'CNY cost edge influences benchmark merchant pricing.', chokepointNote: 'Dependence on basic fermentation/chemical blocks.', mitigation: 'Move up the value curve into patented CDMO, peptides, and complex synthesis.' },
      { code: 'US', severity: 'Moderate', why: 'Core customer base for innovator biotech/pharma CDMO outsourcing.', policyNote: 'Biosecure-style supply-chain diversification acts as tailwind vs. regulatory scrutiny.', fxNote: 'USD-denominated contracts with multi-year take-or-pay terms.', chokepointNote: 'Strict USFDA cGMP audit cadence.', mitigation: 'Multi-site regulatory approvals (USFDA/EDQM/PMDA) and zero-defect compliance.' },
    ],
  },

  // 15. Hospitals & Diagnostics
  {
    id: 'hospitals-diagnostics',
    label: 'Hospitals & Diagnostics',
    strongKeywords: ['hospital', 'hospitals', 'diagnostics', 'healthcare services', 'healthcare provider', 'pathology', 'clinic', 'medical centers'],
    keywords: ['healthcare facility', 'imaging center', 'lab services', 'beds', 'arpo'],
    summaryNote: 'Asset-intensive local healthcare delivery turning medical equipment, clinical specialists, and pharma consumables into inpatient/outpatient and diagnostic revenue.',
    chokepointTags: ['Doctor retention & wage cost', 'Equipment import costs', 'Insurer/payer reimbursement'],
    suppliers: [
      mkSupplier('medeq', 'Global MedTech & Imaging Equipment OEMs', 'Capex Equipment', 'MRI/CT scanners, robotic surgery systems & automated lab analyzers.', 'If import duties/FX jump → Lifts per-bed hospital capex payback period.', 'Dual-Source', 'US', 'Capex Anchor'),
      mkSupplier('docs', 'Specialist Doctors, Nurses & Technicians', 'Clinical Talent', 'Surgeons, intensivists, pathologists & nursing staff.', 'If talent poaches → Raises clinical payout share of net revenue.', 'Diversified / Commodity', 'hq', 'Key Cost Base'),
      mkSupplier('cons', 'Reagents, Implants, Stents & Pharma Stock', 'Consumables', 'Diagnostic kits, surgical implants, blood products & hospital pharmacy.', 'If price caps expand → Trims margin on procedural consumables.', 'Dual-Source', 'global', 'Variable BOM'),
      mkSupplier('real', 'Healthcare Real Estate & Power/Oxygen', 'Facilities', 'Leased hospital shells, redundant grid power & medical gas plants.', 'If leases escalate → Slightly weighs on mature-unit EBITDA.', 'Diversified / Commodity', 'hq', 'Fixed Infra'),
    ],
    customers: [
      mkCustomer('cash', 'Self-Pay / Out-of-Pocket Patients', 'Cash Channel', 'Outpatient consults, health checks, surgeries & elective procedures.', 'If occupancy climbs → Fastest-margin payer mix improvement.', 'Diversified / Commodity', 'hq', 'High-Yield Mix'),
      mkCustomer('ins', 'Private Health Insurers & TPAs', 'Insured Channel', 'Cashless inpatient procedures under negotiated tariff schedules.', 'If insurer pushback rises → Slows annual tariff escalation.', 'Dual-Source', 'hq', 'Growing Base'),
      mkCustomer('gov', 'Government Health Schemes & Corporate Panels', 'Public Schemes', 'Empaneled treatment packages for public/corporate beneficiaries.', 'If receivables stretch → Increases working capital days.', 'Single-Source', 'hq', 'Volume Filler'),
      mkCustomer('medtour', 'Medical Tourism & International Patients', 'FX Upside', 'High-acuity tertiary surgeries (oncology, cardiac, transplant).', 'If travel softens → Moderates highest-ARPOB revenue slice.', 'Diversified / Commodity', 'export', 'Premium Mix'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Low', why: 'Major source of high-end imaging, robotic surgery, and diagnostic reagents.', policyNote: 'Import duty changes affect new hospital capex cost per bed.', fxNote: 'USD-linked equipment and specialty reagent contracts.', chokepointNote: 'Spare-part service turnaround for specialized imaging machines.', mitigation: 'Multi-year OEM maintenance contracts and rising generic/local reagent mix.' },
    ],
  },

  // 16. FMCG & Consumer Staples
  {
    id: 'fmcg',
    label: 'FMCG & Consumer Staples',
    strongKeywords: ['fmcg', 'consumer staples', 'packaged foods', 'personal care', 'household products', 'beverages', 'tobacco', 'soap', 'cosmetics'],
    keywords: ['dairy', 'snacks', 'biscuits', 'shampoo', 'detergent', 'consumer goods'],
    summaryNote: 'Brand-led staple franchise converting agricultural commodities, edible oils, and packaging resins into high-turn everyday essentials distributed across retail & quick-commerce.',
    chokepointTags: ['Agri/palm-oil inflation', 'Crude-linked packaging', 'Rural vs. urban demand'],
    suppliers: [
      mkSupplier('agri', 'Agri Inputs (Palm Oil, Wheat, Sugar, Cocoa)', 'Raw Materials', 'Edible oils, grains, dairy, tea/coffee, spices & botanical oils.', 'If monsoon/global crop fails → Compresses gross margin before price hikes.', 'Diversified / Commodity', 'global', 'Core Commodity'),
      mkSupplier('chem', 'Surfactants, Fragrances & Specialty Chem', 'Formulation', 'LABSA, soda ash, palm-kernel derivatives & active care ingredients.', 'If crude jumps → Raises personal & home-care input costs.', 'Dual-Source', 'global', 'Key Input'),
      mkSupplier('pkg', 'Flexible Films, Cartons, Glass & PET Bottles', 'Packaging', 'Polymer laminates, tubes, rigid plastics & paperboard cartons.', 'If resin prices spike → Impacts unit packaging margin.', 'Diversified / Commodity', 'hq', 'Packaging BOM'),
      mkSupplier('media', 'Advertising, Digital Media & Influencers', 'Brand Spend', 'TV, digital video, retail media & trade promotion schemes.', 'If competition surges → Lifts A&P spend to defend market share.', 'Diversified / Commodity', 'hq', 'Growth Lever'),
      mkSupplier('copack', 'Contract Packers & Cold/Dry Freight Fleets', 'Fulfillment', 'Third-party manufacturing lines & pan-country distribution trucking.', 'If diesel rises → Increases secondary freight cost per case.', 'Diversified / Commodity', 'hq', 'Execution Base'),
    ],
    customers: [
      mkCustomer('gt', 'General Trade / Kirana & Mom-and-Pop Stores', 'General Trade', 'Distributor-led neighborhood retail reaching rural & semi-urban buyers.', 'If rural income softens → Slows staple volume growth & grammage.', 'Diversified / Commodity', 'hq', 'Volume Backbone'),
      mkCustomer('mt', 'Modern Trade, Hypermarkets & Direct Chains', 'Modern Trade', 'Supermarkets, cash-and-carry & organized grocery retail.', 'If chain terms tighten → Higher slotting/promotional trade spend.', 'Dual-Source', 'hq', 'Urban Anchor'),
      mkCustomer('qc', 'E-Commerce & Quick-Commerce Platforms', 'Digital Channel', 'Fast-growing online grocery, D2C storefronts & 10-minute delivery.', 'If channel fees climb → Tests net realization vs. rapid volume growth.', 'Dual-Source', 'hq', 'Fastest Growth'),
      mkCustomer('exp', 'International Subsidiaries & Export Markets', 'Exports', 'Regional diaspora & emerging-market consumer franchises.', 'If EM currencies slip → Translates softer into reported sales.', 'Diversified / Commodity', 'export', 'Optionality'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'Moderate', why: 'Edible oils (palm/sunflower), cocoa, coffee, and packaging resins track global benchmarks.', policyNote: 'Import duties on crude palm/edible oils directly affect food & soap margins.', fxNote: 'Local currency depreciation raises landed commodity bills.', chokepointNote: 'Maritime freight and El Niño weather shocks.', mitigation: 'Grammage management, forward commodity cover, and strong brand pricing power.' },
    ],
  },

  // 17. Retail & E-Commerce
  {
    id: 'retail-ecommerce',
    label: 'Retail & E-Commerce',
    strongKeywords: ['retail', 'e-commerce', 'ecommerce', 'department store', 'specialty retail', 'supermarket', 'grocery', 'fashion retail', 'jewelry', 'jewellery', 'footwear'],
    keywords: ['omnichannel', 'apparel retail', 'hypermarket', 'marketplace', 'q-commerce'],
    summaryNote: 'Inventory-turn and footfall business balancing merchandise sourcing, store leases/fulfillment networks, and omnichannel consumer demand.',
    chokepointTags: ['Inventory markdowns', 'Real-estate lease/freight costs', 'Consumer discretionary swings'],
    suppliers: [
      mkSupplier('brands', 'Branded Vendors & Private-Label Factories', 'Merchandise', 'Apparel, electronics, groceries, footwear & home goods.', 'If vendor prices/tariffs rise → Tests gross margin vs. pass-through.', 'Diversified / Commodity', 'global', 'Core Inventory'),
      mkSupplier('3p', 'Third-Party Sellers & Artisans (Online)', 'Marketplace Supply', 'Independent merchants supplying broad long-tail SKUs.', 'If seller churn rises → Reduces selection & ad/commission pools.', 'Diversified / Commodity', 'hq', 'Long-Tail Mix'),
      mkSupplier('re', 'Malls, High-Street Landlords & Warehouses', 'Real Estate', 'Store leases, dark stores & automated regional fulfillment centers.', 'If SSSG slows → Fixed leases create swift negative operating leverage.', 'Diversified / Commodity', 'hq', 'Fixed Cost Base'),
      mkSupplier('log', 'Last-Mile Couriers & 3PL Freight Partners', 'Logistics', 'Parcel fleets, line-haul trucks & cross-border air/ocean shipping.', 'If fuel/labor spikes → Raises cost per shipped order.', 'Dual-Source', 'hq', 'Delivery Cost'),
      mkSupplier('tech', 'POS, ERP, Cloud & Payment Gateways', 'Retail Tech', 'Inventory forecasting, loyalty apps, UPI/card checkout & CRM.', 'If disrupted → Direct downtime loss during peak festive quarters.', 'Dual-Source', 'global', 'Ops Backbone'),
    ],
    customers: [
      mkCustomer('store', 'Walk-In Physical Store Shoppers', 'Brick & Mortar', 'In-store discretionary & essential shopping driving SSSG.', 'If footfall dips → Prompts deeper seasonal end-of-season markdowns.', 'Diversified / Commodity', 'hq', 'Core Footfall'),
      mkCustomer('online', 'Online, App & Quick-Commerce Shoppers', 'Digital', 'Home delivery, click-and-collect & subscription loyalty buyers.', 'If return rates climb → Erodes net contribution per order.', 'Diversified / Commodity', 'hq', 'Growth Channel'),
      mkCustomer('ads', 'Retail Media Brands & Advertisers', 'High-Margin Line', 'Sponsored shelf/search placements & vendor marketing rebates.', 'If ad pools grow → Lifts consolidated EBITDA margins materially.', 'Diversified / Commodity', 'hq', 'Margin Booster'),
      mkCustomer('b2b', 'B2B Institutional, Corporate & Wholesale', 'Wholesale', 'Bulk corporate gifting, HORECA supply & franchise stores.', 'If credit cycles tighten → Slows wholesale receivable turns.', 'Diversified / Commodity', 'hq', 'Adjacent Line'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major global sourcing base for apparel, footwear, electronics, and home merchandise.', policyNote: 'Import tariffs and quality-control standards raise landed merchandise costs.', fxNote: 'CNY/USD moves shift sourcing margin parity.', chokepointNote: 'Seasonal ocean-freight disruptions affect festive stock arrivals.', mitigation: 'Vendor diversification across India, Vietnam, Bangladesh & nearshoring hubs.' },
    ],
  },

  // 18. Textiles & Apparel
  {
    id: 'textiles-apparel',
    label: 'Textiles & Apparel',
    strongKeywords: ['textiles', 'textile', 'apparel', 'garments', 'spinning', 'yarn', 'fabric', 'home textiles', 'cotton', 'readymade'],
    keywords: ['denim', 'knitwear', 'polyester', 'viscose', 'weaving'],
    summaryNote: 'Export-oriented fiber-to-fashion chain converting cotton, synthetic yarns, and dyes into finished home linens and garments for global retail brands.',
    chokepointTags: ['Cotton/polyester price swings', 'US/EU buyer inventory cycles', 'Tariff parity (FTA)'],
    suppliers: [
      mkSupplier('fiber', 'Cotton, Viscose & Synthetic Fiber Producers', 'Fibers', 'Raw cotton bales, polyester staple fiber (PSF) & modal/viscose.', 'If cotton spikes above global parity → Squeezes spinning & garment spreads.', 'Diversified / Commodity', 'hq', 'Primary BOM'),
      mkSupplier('dye', 'Textile Dyes, Enzymes & Finishing Chemicals', 'Chemicals', 'Reactive dyes, softening agents & water-recycling chemistry.', 'If restricted → Raises effluent treatment & ESG compliance cost.', 'Dual-Source', 'CN', 'Process Input'),
      mkSupplier('mach', 'Looms, Spinning Frames & Sewing Machinery', 'Equipment', 'Automated air-jet looms, spinning rotors & stitching lines.', 'If capex delays → Slows value-added capacity expansion.', 'Dual-Source', 'EU', 'Plant Capex'),
      mkSupplier('pwr', 'Grid Power, Biomass Steam & Water', 'Utilities', 'Continuous mill power & zero-liquid-discharge dyeing utilities.', 'If power tariffs jump → Elevates conversion cost per kg.', 'Single-Source', 'hq', 'Utility Cost'),
    ],
    customers: [
      mkCustomer('us-ret', 'US Big-Box & Specialty Apparel Retailers', 'US Exports', 'Bed/bath home textiles, knitwear & private-label garments.', 'If US retail destocks → Triggers sharp quarterly volume troughs.', 'Dual-Source', 'US', 'Export Anchor'),
      mkCustomer('eu-ret', 'European & UK Fashion Brands', 'EU Exports', 'Sustainable cotton apparel, denim & technical fabrics.', 'If FTA/tariff shifts occur → Changes competitiveness vs. peer nations.', 'Dual-Source', 'EU', 'Export Channel'),
      mkCustomer('dom', 'Domestic Apparel Brands & Retailers', 'Domestic Mix', 'Branded garments, ethnic wear, shirting & yarn sales.', 'If festive demand holds → Smooths volatile global export orders.', 'Diversified / Commodity', 'hq', 'Domestic Base'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Largest global import market for home textiles and apparel.', policyNote: 'Import tariff differentials and forced-labor supply traceability audits.', fxNote: 'USD export sales naturally hedge dollar-linked cotton/fuel costs.', chokepointNote: 'Retail inventory gluts cause abrupt order deferrals.', mitigation: 'Vertical integration, recycled fibers, and China+1 retail diversification.' },
      { code: 'EU', severity: 'Moderate', why: 'Core fashion export buyer enforcing strict sustainability standards.', policyNote: 'Carbon/water traceability and chemical safety (REACH) mandates.', fxNote: 'EUR/GBP FX hedging protects margins.', chokepointNote: 'Red Sea maritime delays lengthen seasonal fashion lead times.', mitigation: 'Green-certified mills and renewable captive power.' },
    ],
  },

  // 19. Specialty Chemicals
  {
    id: 'specialty-chemicals',
    label: 'Specialty Chemicals',
    strongKeywords: ['specialty chemicals', 'speciality chemicals', 'chemicals', 'fluorochemicals', 'dyes & pigments', 'petrochemicals', 'industrial gases', 'adhesives'],
    keywords: ['catalysts', 'surfactants', 'resins', 'refrigerants', 'polymer additives'],
    summaryNote: 'Research-driven chemical processor turning crude-linked petrochemicals, bromine, and fluorspar into customized performance molecules for pharma, agro, EV, and industrial buyers.',
    chokepointTags: ['China capacity cycles', 'Crude/feedstock spreads', 'EHS/environmental compliance'],
    suppliers: [
      mkSupplier('petro', 'Petrochemical Base Feedstocks', 'Feedstocks', 'Benzene, toluene, phenol, methanol, ethylene & natural gas.', 'If crude derivatives spike → Compresses spread until contract reset.', 'Diversified / Commodity', 'global', 'Primary Feed'),
      mkSupplier('min', 'Fluorspar, Bromine, Sulfur & Salt Minerals', 'Minerals', 'Industrial salt, bromine brine, fluorspar & specialty ores.', 'If mined supply tightens → Directly lifts specialty molecule costs.', 'Dual-Source', 'CN', 'Critical Mineral'),
      mkSupplier('cat', 'Catalysts, Solvents & Packaging Drums', 'Process Inputs', 'Noble-metal catalysts, ISO tanks & UN-certified chemical drums.', 'If freight rises → Increases hazardous cargo shipping bills.', 'Dual-Source', 'global', 'Process Input'),
      mkSupplier('pwr', 'Captive Power, Steam & Effluent Treatment', 'Utilities', 'Process steam, continuous power & hazardous-waste disposal.', 'If environmental orders halt plants → Stops high-value continuous lines.', 'Single-Source', 'hq', 'License to Operate'),
    ],
    customers: [
      mkCustomer('ind', 'Industrial, Coatings & Construction Buyers', 'Industrial', 'Additives, resins, adhesives, pigments & waterproofing agents.', 'If global manufacturing slows → Moderates volume dispatch growth.', 'Diversified / Commodity', 'global', 'Core Base'),
      mkCustomer('life', 'Pharma, Agro & Personal Care Innovators', 'Life Sciences', 'High-margin custom intermediates, fragrances & active inputs.', 'If innovator demand rebounds → Fastest driver of margin recovery.', 'Dual-Source', 'export', 'Margin Anchor'),
      mkCustomer('auto', 'Auto, Electronics, Solar & Battery Chains', 'New-Age Tech', 'Fluoropolymers, electrolytes, cooling fluids & semiconductor gases.', 'If EV/electronics scales → Structurally upgrades product mix.', 'Dual-Source', 'global', 'Growth Mix'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'China acts as both key mineral feedstock supplier and aggressive pricing competitor.', policyNote: 'Chinese excess capacity triggers global price dumping & anti-dumping duties.', fxNote: 'CNY export pricing sets marginal floor on commodity grades.', chokepointNote: 'Dependence on select fluorochemical/intermediate precursors.', mitigation: 'Backward integration, long-term formula-priced contracts, and patented niche grades.' },
    ],
  },

  // 20. Agrochemicals & Fertilizers
  {
    id: 'agrochemicals',
    label: 'Agrochemicals & Fertilizers',
    strongKeywords: ['agrochemicals', 'pesticides', 'fertilizers', 'fertilisers', 'crop protection', 'herbicides', 'insecticides', 'fungicides', 'seeds'],
    keywords: ['urea', 'dap', 'npk', 'agri inputs', 'phosphoric'],
    summaryNote: 'Seasonal agricultural input producer converting natural gas, rock phosphate, potash, and technical intermediates into crop nutrients and protection solutions.',
    chokepointTags: ['Monsoon & global crop prices', 'Gas/phosphate import parity', 'Channel inventory & subsidies'],
    suppliers: [
      mkSupplier('gas', 'Natural Gas, Ammonia & Sulfur Supply', 'Feedstocks', 'Pipeline/RLNG gas (urea) and sulfuric acid/ammonia feedstocks.', 'If LNG/gas jumps → Raises production cost and subsidy receivables.', 'Dual-Source', 'global', 'Energy Feed'),
      mkSupplier('phos', 'Rock Phosphate, Phosphoric Acid & Potash', 'Imported Nutrients', 'Mined nutrient concentrates sourced mainly from resource-rich basins.', 'If import contracts reprice → Immediately shifts complex fertilizer margins.', 'Dual-Source', 'global', 'Import Chokepoint'),
      mkSupplier('tech', 'Active Ingredient (Technical) Intermediates', 'Crop Tech', 'Agrochemical technicals & patented synthesis precursors.', 'If global generic oversupply hits → Causes steep inventory write-downs.', 'Dual-Source', 'CN', 'Volatility Driver'),
      mkSupplier('pkg', 'HDPE Bags, Bottles & Rural Freight', 'Packaging / Rail', 'Bulk rail rakes, coated sacks & last-mile rural warehouse hubs.', 'If delayed in peak sowing → Misses irreversible seasonal window.', 'Diversified / Commodity', 'hq', 'Seasonal Link'),
    ],
    customers: [
      mkCustomer('farm', 'Domestic Farmers (via Agri-Retailers)', 'Domestic Season', 'Kharif/Rabi fertilizers, hybrid seeds & branded crop-protection.', 'If rainfall deviates → Directly dictates seasonal sales & returns.', 'Diversified / Commodity', 'hq', 'Core Volume'),
      mkCustomer('exp', 'Global Crop-Protection Markets (LatAm/US/EU)', 'Exports', 'Post-patent technicals, formulations & custom CDMO molecules.', 'If global destocking lasts → Depresses export realizations.', 'Dual-Source', 'export', 'Export Line'),
      mkCustomer('gov', 'Government Subsidy Settlement Programs', 'Subsidy Flow', 'Sovereign fertilizer subsidy payments offsetting capped farmer MRP.', 'If budget disbursal lags → Stretches working-capital debt levels.', 'Single-Source', 'hq', 'Cash-Flow Gate'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'Major source of crop-protection technicals and global price setter in generic molecules.', policyNote: 'Export quotas or dumping reshape seasonal nutrient & technical pricing.', fxNote: 'USD-linked import contracts require active hedging.', chokepointNote: 'Sudden supply curbs during peak sowing windows.', mitigation: 'Multi-region rock phosphate contracts, backward synthesis & domestic branded mixes.' },
      { code: 'BR', severity: 'Moderate', why: 'Massive global export destination for crop-protection formulations (LatAm).', policyNote: 'Strict agronomic registration timelines.', fxNote: 'BRL swings affect farmer affordability & distributor credit.', chokepointNote: 'Long distributor payment cycles.', mitigation: 'Conservative channel credit limits and multi-geography export footprint.' },
    ],
  },

  // 21. Paints & Building Materials
  {
    id: 'paints-building',
    label: 'Paints & Building Materials',
    strongKeywords: ['paints', 'coatings', 'building materials', 'ceramics', 'tiles', 'sanitaryware', 'plywood', 'laminates', 'pvc pipes', 'adhesives', 'construction materials'],
    keywords: ['varnish', 'putty', 'waterproofing', 'wood panels', 'faucets', 'glass'],
    summaryNote: 'Housing-linked branded materials franchise converting TiO2, crude-based monomers, PVC resins, and natural gas into architectural coatings, tiles, pipes, and interiors.',
    chokepointTags: ['Crude/TiO2/PVC spreads', 'Dealer tinting networks', 'Housing & repaint demand'],
    suppliers: [
      mkSupplier('tio2', 'Titanium Dioxide (TiO2) & Pigments', 'Primary Pigment', 'Rutile/anatase TiO2 grades driving paint opacity and whiteness.', 'If TiO2 tightens → Key swing factor in decorative paint gross margins.', 'Dual-Source', 'CN', 'Core Input'),
      mkSupplier('resin', 'Crude Derivatives, Monomers & PVC Resin', 'Polymers', 'Emulsion monomers, solvents, PVC resin & melamine chemicals.', 'If crude rebounds → Compresses pipe, laminate & paint spreads.', 'Diversified / Commodity', 'global', 'Crude-Linked'),
      mkSupplier('gas', 'Natural Gas, Clay & Silica Sand', 'Kiln Inputs', 'Energy fueling ceramic/glass kilns plus clay & feldspar minerals.', 'If gas spikes → Immediately hurts ceramic tile & glass margins.', 'Dual-Source', 'hq', 'Energy Driver'),
      mkSupplier('pkg', 'Metal Cans, Plastic Buckets & Pallets', 'Packaging', 'Tinplate pails, polymer buckets & corrugated transit boxes.', 'If steel/resin rises → Adds secondary packaging inflation.', 'Diversified / Commodity', 'hq', 'Packaging BOM'),
    ],
    customers: [
      mkCustomer('rep', 'Retail Homeowners & Repaint Demand', 'Decorative / Retail', 'Interior/exterior paints, tiles, pipes & sanitaryware via dealers.', 'If consumer sentiment cools → Shifts mix toward economy tiers.', 'Diversified / Commodity', 'hq', 'High-Margin Core'),
      mkCustomer('proj', 'Real Estate Developers & Infra Projects', 'B2B Projects', 'Bulk institutional orders for residential, commercial & civic builds.', 'If real-estate launches slow → Delays project order execution.', 'Diversified / Commodity', 'hq', 'Volume Channel'),
      mkCustomer('ind', 'Auto & Industrial Coatings / OEMs', 'Industrial', 'Protective coatings for vehicles, pipelines, appliances & machinery.', 'If industrial output dips → Modest cyclical volume drag.', 'Dual-Source', 'hq', 'Industrial Mix'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major source of TiO2 pigments, PVC resin benchmarks, and competing low-cost tiles.', policyNote: 'Anti-dumping duties on PVC/tiles influence domestic pricing power.', fxNote: 'USD-linked chemical imports fluctuate with FX.', chokepointNote: 'Maritime container costs affect heavy building-material trade.', mitigation: 'Strong dealer loyalty, backward monomer plants, and brand pricing power.' },
    ],
  },

  // 22. Steel & Ferrous Metals
  {
    id: 'steel-metals',
    label: 'Steel & Ferrous Metals',
    strongKeywords: ['steel', 'iron & steel', 'ferrous', 'sponge iron', 'stainless steel', 'alloys', 'pig iron'],
    keywords: ['hrc', 'crc', 'rebar', 'tmt', 'flat steel', 'long steel', 'metallurgy'],
    summaryNote: 'Capital-heavy integrated or EAF producer converting iron ore, coking coal, scrap, and power into flat/long steel priced against global China-linked export parity.',
    chokepointTags: ['Coking coal & iron ore spreads', 'Global steel oversupply', 'Carbon/CBAM rules'],
    suppliers: [
      mkSupplier('iron', 'Iron Ore & Pellet Suppliers (or Captive)', 'Core Ore', 'Lump ore, fines & iron-ore pellets feeding blast/DRI furnaces.', 'If ore rises faster than steel → Rapidly squeezes EBITDA/tonne.', 'Dual-Source', 'hq', 'Primary Input'),
      mkSupplier('coal', 'Hard Coking Coal & Thermal Energy', 'Metallurgical Fuel', 'Imported metallurgical coal used inside blast furnaces.', 'If Australian coal spikes → Single largest non-captive cost shock.', 'Dual-Source', 'AU', 'Import Chokepoint'),
      mkSupplier('scrap', 'Ferrous Scrap, Sponge Iron & Ferro Alloys', 'Metallic Charge', 'Recycled steel scrap, ferro-chrome, manganese & nickel (stainless).', 'If alloy swings → Alters stainless & EAF conversion spreads.', 'Diversified / Commodity', 'global', 'Alloy Input'),
      mkSupplier('rail', 'Bulk Rail, Ports & Captive Power', 'Logistics', 'Inland ore transport, coal import terminals & heavy-load power.', 'If freight/grid lags → Interrupts continuous furnace utilization.', 'Single-Source', 'hq', 'Heavy Infra'),
    ],
    customers: [
      mkCustomer('inf', 'Construction, Infra & Real Estate', 'Long Steel', 'TMT bars, structural beams & wire rods for civic/private projects.', 'If gov infra capex pauses → Softens domestic rebar realizations.', 'Diversified / Commodity', 'hq', 'Volume Anchor'),
      mkCustomer('auto', 'Automotive, Appliances & Engineering OEMs', 'Flat Steel', 'Value-added HRC/CRC, galvanized sheets & precision tubes.', 'If OEM demand stays firm → Sustains higher contract margins.', 'Dual-Source', 'hq', 'Value-Added Mix'),
      mkCustomer('exp', 'Global Steel Export Markets (EU / MENA)', 'Exports', 'Exported slabs, coils & specialty steel grades.', 'If EU CBAM carbon fees bite → Raises compliance cost for BF-BOF mills.', 'Diversified / Commodity', 'EU', 'Export Valve'),
    ],
    primaryExternalCountries: [
      { code: 'AU', severity: 'Moderate', why: 'Dominant global seaborne supplier of premium hard coking coal.', policyNote: 'Mining royalties and weather-linked Queensland port disruptions.', fxNote: 'USD-priced coal contracts impact local mill cash costs.', chokepointNote: 'Limited substitute basins for equivalent blast-furnace coke strength.', mitigation: 'Blend lower-grade coals, expand captive ore, and add EAF/scrap capacity.' },
      { code: 'CN', severity: 'High', why: 'Global steel margin benchmark; surging Chinese exports depress international prices.', policyNote: 'Safeguard/anti-dumping duties materially swing domestic steel spreads.', fxNote: 'CNY export prices set regional landed parity.', chokepointNote: 'Persistent property-sector slowdown spills surplus steel onto exports.', mitigation: 'Higher value-added automotive/coated steel share and cost leadership.' },
    ],
  },

  // 23. Non-Ferrous Metals & Mining
  {
    id: 'mining-metals',
    label: 'Non-Ferrous Metals & Mining',
    strongKeywords: ['mining', 'aluminum', 'aluminium', 'copper', 'zinc', 'coal mining', 'metals & mining', 'minerals', 'gold mining', 'iron ore'],
    keywords: ['bauxite', 'alumina', 'smelter', 'silver', 'nickel', 'lead', 'ores'],
    summaryNote: 'Resource extraction and smelting franchise converting mineral deposits, power, and heavy machinery into exchange-priced industrial and precious metals.',
    chokepointTags: ['LME/COMEX price cycles', 'Power & fuel intensity', 'Mining permits & royalties'],
    suppliers: [
      mkSupplier('ore', 'Captive Leases & Concentrate Feedstocks', 'Mineral Base', 'Bauxite, copper/zinc concentrates, coal seams & mineral ore bodies.', 'If grades decline or royalty rises → Lifts unit cash cost of extraction.', 'Single-Source', 'hq', 'Resource Base'),
      mkSupplier('pwr', 'Captive Power Plants & Renewable Energy', 'Smelting Energy', 'Continuous baseload power critical for aluminum/zinc electrolysis.', 'If coal/power spikes → Single largest swing in smelting cash cost.', 'Dual-Source', 'hq', 'Primary Cost'),
      mkSupplier('chem', 'Caustic Soda, Calcined Coke & Explosives', 'Consumables', 'Alumina refining chemicals, carbon anodes & mining explosives.', 'If tight → Raises per-tonne refining conversion costs.', 'Dual-Source', 'global', 'Refining Input'),
      mkSupplier('eq', 'Heavy Earthmoving Gear, Rail & Ports', 'Mining Infra', 'Dumpers, draglines, crushers, slurry pipelines & bulk berths.', 'If delayed → Slows mine stripping and volume ramp-up.', 'Dual-Source', 'global', 'Capex / Ops'),
    ],
    customers: [
      mkCustomer('ind', 'Power Grids, Wires, Cables & EV Buyers', 'Electrification', 'Copper rods, aluminum conductors & battery/grid foils.', 'If grid/EV buildout accelerates → Supports structural pricing floor.', 'Diversified / Commodity', 'global', 'Structural Demand'),
      mkCustomer('auto', 'Auto, Aerospace & Packaging Converters', 'Downstream FRP', 'Rolled sheets, beverage cans, extrusions & precision castings.', 'If downstream share grows → Buffers raw LME price swings.', 'Diversified / Commodity', 'export', 'Value-Added Mix'),
      mkCustomer('util', 'Utilities, Cement & Industrial Smelters', 'Bulk Fuel/Ore', 'Thermal coal, industrial minerals & refined bulk metals.', 'If global PMIs weaken → Softens spot premiums over benchmark.', 'Diversified / Commodity', 'hq', 'Bulk Offtake'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'Accounts for ~half of global industrial metal demand and smelting capacity.', policyNote: 'Stimulus cycles or smelting caps directly move LME aluminum/copper/zinc.', fxNote: 'Global metals are quoted in USD.', chokepointNote: 'Concentration in global concentrate refining capacity.', mitigation: 'First-quartile cost curve, captive mines/power, and downstream conversion mix.' },
    ],
  },

  // 24. Cement & Aggregates
  {
    id: 'cement',
    label: 'Cement & Aggregates',
    strongKeywords: ['cement', 'concrete', 'ready mix', 'aggregates', 'clinker'],
    keywords: ['limestone', 'rmc', 'masonry'],
    summaryNote: 'Regional bulk-building-material business pairing captive limestone reserves, petcoke/thermal energy, and heavy freight to serve local housing and infrastructure demand.',
    chokepointTags: ['Petcoke/coal fuel prices', 'Road/rail freight radius', 'Regional capacity gluts'],
    suppliers: [
      mkSupplier('lime', 'Captive Limestone Mines & Fly Ash / Slag', 'Raw Material', 'Limestone quarries, gypsum, blast-furnace slag & power-plant fly ash.', 'If mining leases expire/delay → Escalates auction royalty costs.', 'Single-Source', 'hq', 'Resource Anchor'),
      mkSupplier('fuel', 'Petcoke, Imported Coal & WHRS/Solar Power', 'Kiln Fuel', 'High-calorific fuel powering rotary kilns and grinding mills.', 'If petcoke/coal rallies → Biggest quarterly swing in EBITDA/tonne.', 'Dual-Source', 'US', 'Energy Driver'),
      mkSupplier('log', 'Trucking Fleets, Rail Wagons & Bulk Terminals', 'Freight', 'Outbound heavy freight limiting economical dispatch radius.', 'If diesel/tolls climb → Raises delivered cost per bag.', 'Diversified / Commodity', 'hq', 'High Freight Cost'),
      mkSupplier('bag', 'Polypropylene Woven Bags & Clinker Additives', 'Packaging', 'PP sacks, grinding aids & spare kiln refractories.', 'If polymer costs jump → Minor per-bag margin impact.', 'Diversified / Commodity', 'hq', 'Standard Input'),
    ],
    customers: [
      mkCustomer('trade', 'Retail Trade / Individual Home Builders (IHB)', 'Trade Channel', 'Bagged cement sold via regional dealers & hardware counters.', 'If rural housing holds → Higher realization than bulk institutional sales.', 'Diversified / Commodity', 'hq', 'Margin Pillar'),
      mkCustomer('infra', 'Highways, Railways, Metro & Civic Infra', 'Non-Trade / B2B', 'Bulk cement and ready-mix concrete (RMC) for public works.', 'If election/monsoon slows execution → Dips quarterly volume utilization.', 'Diversified / Commodity', 'hq', 'Volume Driver'),
      mkCustomer('re', 'Commercial & Residential Real Estate', 'Developers', 'Direct bulk contracts for urban high-rise construction.', 'If credit conditions tighten → Stretches non-trade receivables.', 'Diversified / Commodity', 'hq', 'Urban Mix'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Low', why: 'Major benchmark/exporter of petroleum coke (petcoke) used in cement kilns.', policyNote: 'Environmental emissions limits govern petcoke usage share.', fxNote: 'USD-priced imported coal and petcoke.', chokepointNote: 'Maritime dry-bulk freight spikes.', mitigation: 'Waste-heat recovery (WHRS), green power, and alternative fuel substitution.' },
    ],
  },

  // 25. Oil & Gas Upstream (E&P)
  {
    id: 'oil-gas-upstream',
    label: 'Oil & Gas Upstream (E&P)',
    strongKeywords: ['oil & gas - exploration', 'oil exploration', 'upstream', 'e&p', 'crude oil production', 'natural gas production', 'oilfield services'],
    keywords: ['drilling', 'offshore', 'shale', 'hydrocarbon', 'rig'],
    summaryNote: 'Commodity-priced hydrocarbon producer deploying rigs, seismic engineering, and pipeline infrastructure to extract crude oil, natural gas, and condensate.',
    chokepointTags: ['Brent/WTI & gas realizations', 'Windfall/royalty taxes', 'Rig & reservoir depletion'],
    suppliers: [
      mkSupplier('rig', 'Drilling Rigs & Oilfield Services (OFS)', 'Drilling', 'Onshore/offshore rigs, directional drilling, fracking & logging.', 'If rig day-rates surge → Inflates finding & development capex.', 'Dual-Source', 'US', 'Capex Driver'),
      mkSupplier('pipe', 'OCTG Pipes, Subsea Trees & Valves', 'Equipment', 'Corrosion-resistant casing, wellheads & subsea production hardware.', 'If steel/tariff tightens → Extends deepwater project timelines.', 'Dual-Source', 'global', 'Project BOM'),
      mkSupplier('mid', 'Pipelines, FPSOs & Gathering Terminals', 'Evacuation', 'Midstream transport moving crude/gas to refineries & LNG hubs.', 'If constrained → Forces localized price discounts or flaring limits.', 'Single-Source', 'hq', 'Takeaway Gate'),
      mkSupplier('eng', 'Reservoir Software & Geologists', 'Technical', 'Seismic imaging, reservoir modeling & safety operations.', 'If specialized labor tightens → Slows reserve replacement ratio.', 'Dual-Source', 'global', 'Core Skill'),
    ],
    customers: [
      mkCustomer('ref', 'Oil Refineries & Crude Export Buyers', 'Crude Offtake', 'Sweet/sour crude priced at global Brent/WTI benchmarks.', 'If oil prices fall → Direct revenue and free-cash-flow compression.', 'Diversified / Commodity', 'global', 'Core Revenue'),
      mkCustomer('gas', 'Power Plants, Fertilizer & City Gas Buyers', 'Natural Gas', 'Pipeline/LNG gas sold under regulated or indexed formulas.', 'If gas pricing caps change → Alters margin profile on domestic wells.', 'Dual-Source', 'hq', 'Gas Line'),
      mkCustomer('pet', 'Petrochemical Condensate & LPG Buyers', 'Liquids', 'Natural gas liquids feeding crackers and household cooking fuel.', 'If demand softens → Tracks global energy/polymer cycles.', 'Diversified / Commodity', 'hq', 'Co-Product'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'WTI/Henry Hub benchmarks, oilfield service technology, and shale supply discipline shape prices.', policyNote: 'OPEC+ production policy & energy export/permitting regulations.', fxNote: 'Global crude is priced in USD.', chokepointNote: 'Maritime choke points (Hormuz, Red Sea) swing oil risk premiums.', mitigation: 'Low lifting cost basins, disciplined capex, and balanced oil/gas mix.' },
    ],
  },

  // 26. Oil & Gas Refining & Marketing
  {
    id: 'oil-gas-refining',
    label: 'Oil & Gas Refining & Marketing',
    strongKeywords: ['refining', 'refineries', 'oil marketing', 'petrochemicals', 'downstream oil', 'city gas', 'gas distribution', 'lpg', 'lng', 'oil & gas - integrated', 'lubricants'],
    keywords: ['omc', 'diesel', 'petrol', 'jet fuel', 'cng', 'png', 'pipeline'],
    summaryNote: 'Spread-driven downstream energy processor converting flexible crude slates or LNG into transport fuels, polymers, city gas, and retail fuel station sales.',
    chokepointTags: ['Refining GRM / crack spreads', 'Crude sourcing & maritime risk', 'Regulated retail fuel pricing'],
    suppliers: [
      mkSupplier('crude', 'Global Crude Producers & Traders', 'Feedstock', 'Heavy/sour and sweet crude cargoes sourced across basins.', 'If crude jumps or spreads narrow → Swings GRMs & working capital.', 'Diversified / Commodity', 'global', 'Primary Feed'),
      mkSupplier('lng', 'Spot & Long-Term LNG / Ethane Cargoes', 'Gas Feed', 'Liquefied natural gas and shale ethane feeding crackers/CGD.', 'If LNG spot spikes → Compresses city-gas & petrochemical margins.', 'Dual-Source', 'US', 'Gas Input'),
      mkSupplier('cat', 'Refining Catalysts & Hydrogen/Utilities', 'Operations', 'FCC/hydrocracking catalysts, steam & industrial power.', 'If unplanned outage occurs → Halts high-margin crack capture.', 'Dual-Source', 'EU', 'Plant Reliability'),
      mkSupplier('ship', 'Tankers, VLECs & Cross-Country Pipelines', 'Transport', 'Marine freight and pipeline networks moving crude & finished fuels.', 'If shipping lanes disrupt → Elevates freight & insurance surcharges.', 'Diversified / Commodity', 'global', 'Transit Layer'),
    ],
    customers: [
      mkCustomer('ret', 'Retail Fuel Stations & City Gas Consumers', 'Retail Marketing', 'Petrol, diesel, CNG, PNG & lubricants sold via branded outlets.', 'If retail pump prices freeze during oil spikes → Sharp marketing loss.', 'Diversified / Commodity', 'hq', 'Domestic Volume'),
      mkCustomer('air', 'Aviation, Marine & Industrial Fuel Buyers', 'Commercial Fuels', 'ATF jet fuel, bunker fuel & industrial furnace/gas contracts.', 'If travel/freight dips → Slows high-margin commercial fuel sales.', 'Diversified / Commodity', 'hq', 'B2B Mix'),
      mkCustomer('exp', 'Global Fuel & Polymer Export Markets', 'O2C Exports', 'Ultra-low-sulfur diesel, gasoline, aromatics & polymer grades.', 'If Asian refining capacity grows → Compresses export crack spreads.', 'Diversified / Commodity', 'export', 'Margin Valve'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'High', why: 'Crude oil, LNG cargoes, and refined crack spreads clear in global seaborne markets.', policyNote: 'OPEC+ supply cuts, export windfall taxes, and EV/biofuel mandates.', fxNote: 'USD-denominated crude imports create working-capital FX exposure.', chokepointNote: 'Strait of Hormuz and Red Sea security risks.', mitigation: 'Complex refinery flexibility, long-term feedstock contracts, and retail diversification.' },
    ],
  },

  // 27. Power Generation & Transmission
  {
    id: 'power-generation',
    label: 'Power Generation & Transmission',
    strongKeywords: ['power generation', 'power transmission', 'electric utility', 'utilities', 'thermal power', 'grid', 'electricity', 'power distribution'],
    keywords: ['utility', 'discom', 'substation', 'hvdc', 'coal power', 'hydro'],
    summaryNote: 'Regulated infrastructure utility converting fuel/water/grid rights into stable long-term PPA electricity generation or transmission availability payments.',
    chokepointTags: ['Utility/DISCOM receivable delays', 'Fuel linkage & coal supply', 'Grid capex approvals'],
    suppliers: [
      mkSupplier('coal', 'Domestic/Imported Coal & Gas Linkages', 'Fuel Input', 'Long-term fuel supply agreements powering baseload stations.', 'If coal logistics falter → Lowers plant load factor (PLF) & incentives.', 'Single-Source', 'hq', 'Fuel Anchor'),
      mkSupplier('oem', 'Turbines, Boilers, Transformers & Switchgear', 'Core Equipment', 'BTG sets, HVDC/HVAC transformers & gas-insulated switchgear.', 'If transformer shortages persist → Delays project commissioning.', 'Dual-Source', 'global', 'Capex Bottleneck'),
      mkSupplier('epc', 'Power-Line EPC & Tower Fabricators', 'Grid Build', 'Transmission towers, conductors, cables & right-of-way civil works.', 'If land/forest permits stall → Defers regulated asset capitalization.', 'Diversified / Commodity', 'hq', 'Execution Base'),
      mkSupplier('fin', 'Long-Duration Debt & Green Bond Markets', 'Capital', 'Project loans and fixed-rate bonds funding 15–25 year assets.', 'If yields stay elevated → Trims levered equity IRR on new bids.', 'Diversified / Commodity', 'hq', 'Cost of Capital'),
    ],
    customers: [
      mkCustomer('disc', 'State Utilities / DISCOMs (Long-Term PPAs)', 'Regulated PPA', 'Fixed-return capacity + pass-through energy charges over 25 years.', 'If DISCOM payment delays rise → Stretches working-capital cycle.', 'Single-Source', 'hq', 'Core Cash Flow'),
      mkCustomer('ci', 'Commercial, Industrial & Data-Center Buyers', 'Open Access', 'Direct power contracts serving factories, railways & AI campuses.', 'If demand surges → Drives strong incremental pricing power.', 'Diversified / Commodity', 'hq', 'Growth Channel'),
      mkCustomer('exch', 'Merchant Power Exchanges & Spot Markets', 'Merchant', 'Short-term peak-hour power sold at market-clearing tariffs.', 'If weather/demand spikes → Adds upside; softens in mild seasons.', 'Diversified / Commodity', 'hq', 'Swing Slice'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major source of grid components, transformers, and specialty electrical equipment.', policyNote: 'Domestic security/import rules restrict select grid-connected equipment.', fxNote: 'USD-linked coal/equipment imports.', chokepointNote: 'Global transformer lead times stretching past 18–24 months.', mitigation: 'Multi-year OEM frame orders and regulated fuel-cost pass-through PPAs.' },
    ],
  },

  // 28. Renewables, Solar & Wind
  {
    id: 'renewables-solar',
    label: 'Renewables, Solar & Wind',
    strongKeywords: ['renewable', 'solar', 'wind', 'green hydrogen', 'hydroelectric', 'clean energy', 'photovoltaic'],
    keywords: ['pv module', 'polysilicon', 'inverter', 'turbine', 'ipp', 'bess'],
    summaryNote: 'Clean-energy developer and equipment chain transforming imported solar wafers/cells, wind components, and project finance into 25-year zero-fuel-cost power PPAs.',
    chokepointTags: ['Solar wafer/cell imports', 'Grid evacuation queues', 'Module tariff/ALMM rules'],
    suppliers: [
      mkSupplier('cell', 'Solar Wafers, Cells & Polysilicon Supply', 'Solar Supply', 'Mono-PERC/TOPCon wafers, cells & silver/aluminum paste.', 'If trade tariffs hit → Immediately lifts solar project capex per MW.', 'Single-Source', 'CN', 'Primary Chokepoint'),
      mkSupplier('wind', 'Wind Blades, Gearboxes & Generators', 'Wind OEMs', 'Nacelles, rare-earth generators, bearings & steel towers.', 'If rare-earths or steel spike → Slows wind turbine deliveries.', 'Dual-Source', 'global', 'Wind Input'),
      mkSupplier('inv', 'Inverters, Trackers & Storage Packs', 'BoS Electronics', 'String/central inverters, solar trackers & BESS containers.', 'If delayed → Pushes back grid COD dates.', 'Dual-Source', 'global', 'Balance of Plant'),
      mkSupplier('grid', 'Substation Connectivity & Land Aggregation', 'Infrastructure', 'Contiguous land leases & high-voltage transmission hookups.', 'If evacuation queues lag → Strands completed renewable MWs.', 'Single-Source', 'hq', 'Critical Gate'),
    ],
    customers: [
      mkCustomer('ppa', 'Sovereign / Utility Renewable PPAs', 'Utility Scale', '25-year fixed-tariff solar, wind & hybrid FDRE contracts.', 'If auction tariffs compress → Tests disciplined IRR thresholds.', 'Single-Source', 'hq', 'Core Annuity'),
      mkCustomer('ci', 'Corporate C&I & Hyperscaler Green Buyers', 'Open Access', 'Direct 24/7 clean-energy PPAs serving industrial & AI data centers.', 'If corporate demand grows → Unlocks higher-margin private deals.', 'Diversified / Commodity', 'hq', 'High-Yield Mix'),
      mkCustomer('dist', 'Rooftop Residential & EPC Customers', 'Distributed', 'Subsidized rooftop kits, pumps & captive commercial plants.', 'If subsidy rules shift → Affects retail order momentum.', 'Diversified / Commodity', 'hq', 'Retail Channel'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'Controls dominant global share of solar polysilicon, ingot, wafer, and cell production.', policyNote: 'Import duties, ALMM lists, and export tax rebates drive module pricing.', fxNote: 'USD/CNY moves affect landed cell/module costs.', chokepointNote: 'Deep geographic concentration upstream of module assembly.', mitigation: 'Backward integration into cell/wafer lines and fixed-price module hedges.' },
    ],
  },

  // 29. Telecom & Digital Infrastructure
  {
    id: 'telecom',
    label: 'Telecom & Digital Infrastructure',
    strongKeywords: ['telecom', 'telecommunications', 'wireless', 'broadband', 'tower', 'fiber', 'satellite', '5g'],
    keywords: ['mobile operator', 'isp', 'data carrier', 'spectrum', 'cable'],
    summaryNote: 'Heavy-capex subscription utility converting spectrum licenses, RAN/fiber gear, and tower power into recurring wireless, broadband, and enterprise connectivity cash flows.',
    chokepointTags: ['Spectrum & regulatory levies', 'Tower/energy OpEx', 'ARPU vs. capex cycle'],
    suppliers: [
      mkSupplier('ran', '5G/4G RAN & Core Network Equipment OEMs', 'Network Gear', 'Base stations, radios, antennas & core routing software.', 'If vendor restrictions hit → Forces costly rip-and-replace capex.', 'Dual-Source', 'EU', 'Core Capex'),
      mkSupplier('twr', 'Tower Infrastructure & Fiber Vendors', 'Passive Infra', 'Leased cell towers, dark fiber, small cells & subsea links.', 'If lease escalations persist → Elevates sticky operating expenses.', 'Dual-Source', 'hq', 'Fixed OpEx'),
      mkSupplier('spec', 'Government Spectrum Auctions & Licenses', 'Regulatory', 'Multi-band spectrum rights & annual license/usage fees.', 'If auction bids overheat → Weighs on debt & free cash flow.', 'Single-Source', 'hq', 'Essential Asset'),
      mkSupplier('pwr', 'Grid Electricity, Diesel & Batteries', 'Site Energy', 'Continuous tower power & backup battery storage banks.', 'If grid/fuel costs jump → Direct EBITDA margin drag.', 'Diversified / Commodity', 'hq', 'OpEx Driver'),
    ],
    customers: [
      mkCustomer('mob', 'Retail Mobile Prepaid & Postpaid Users', 'Wireless Core', 'Voice, 4G/5G data plans, roaming & bundled digital content.', 'If ARPU hikes stall → Extends 5G capex payback period.', 'Diversified / Commodity', 'hq', 'Core Cash Flow'),
      mkCustomer('home', 'Home Fiber & Fixed-Wireless Broadband', 'Home Segment', 'High-speed Wi-Fi, OTT bundles & smart-home connectivity.', 'If churn stays low → Improves household LTV and cash stability.', 'Diversified / Commodity', 'hq', 'Growth Pillar'),
      mkCustomer('ent', 'Enterprise Connectivity, Cloud & Data Centers', 'B2B / Enterprise', 'Leased lines, MPLS, IoT, CPaaS & edge cloud hosting.', 'If enterprise spending grows → Diversifies beyond consumer pricing.', 'Diversified / Commodity', 'hq', 'Sticky B2B'),
    ],
    primaryExternalCountries: [
      { code: 'EU', severity: 'Low', why: 'Major European telecom OEMs supply core 4G/5G RAN and switching hardware.', policyNote: 'Trusted-source telecom security clearances shape vendor pools.', fxNote: 'EUR/USD equipment purchases balanced against INR/local billing.', chokepointNote: 'Concentrated global RAN vendor duopoly/oligopoly.', mitigation: 'Multi-vendor OpenRAN architecture and staggered capex cycles.' },
    ],
  },

  // 30. Real Estate & REITs
  {
    id: 'real-estate',
    label: 'Real Estate & REITs',
    strongKeywords: ['real estate', 'reit', 'residential', 'commercial property', 'housing', 'property developer', 'workspace', 'office reit'],
    keywords: ['builder', 'township', 'leasing', 'malls', 'warehousing'],
    summaryNote: 'Land-bank and yield-asset platform converting land, construction inputs, and financing into residential pre-sales or recurring Grade-A office/retail/logistics leases.',
    chokepointTags: ['Interest rates & mortgage EMI', 'Land/approval delays', 'Construction material inflation'],
    suppliers: [
      mkSupplier('land', 'Land Banks, JDA Partners & Municipal Approvals', 'Land / Permits', 'Development rights, zoning clearances & RERA/local permits.', 'If approvals delay → Defers project launch & pre-sales bookings.', 'Single-Source', 'hq', 'Primary Asset'),
      mkSupplier('mat', 'Steel, Cement, Glass & MEP Finishes', 'Construction', 'Structural steel, ready-mix concrete, elevators, HVAC & facade glass.', 'If input costs surge → Compresses fixed-price unit margins.', 'Diversified / Commodity', 'hq', 'Build Cost'),
      mkSupplier('con', 'Civil Contractors & Skilled Labor Pools', 'Execution', 'Turnkey structural, finishing & engineering construction teams.', 'If labor shortages hit → Stretches handover & cash collection dates.', 'Diversified / Commodity', 'hq', 'Delivery Risk'),
      mkSupplier('fin', 'Construction Debt, REITs & Equity Partners', 'Capital', 'Project loans, lease rental discounting (LRD) & JV equity.', 'If interest rates stay high → Raises carry cost & lowers buyer demand.', 'Dual-Source', 'hq', 'Rate-Sensitive'),
    ],
    customers: [
      mkCustomer('res', 'Homebuyers & Investors (Residential Sales)', 'Residential', 'Apartments, villas & plotted developments across segments.', 'If mortgage rates rise → Slows absorption and inventory turns.', 'Diversified / Commodity', 'hq', 'Pre-Sales Engine'),
      mkCustomer('gcc', 'Global Capability Centers & IT Tenants', 'Commercial Office', 'Grade-A leased office campuses & built-to-suit tech parks.', 'If global hiring cools → Moderates net office absorption & rents.', 'Diversified / Commodity', 'global', 'Recurring Yield'),
      mkCustomer('ret', 'Retail Mall Brands & Logistics Occupiers', 'Retail / Ind', 'Shopping-mall anchors, F&B, warehousing & data-center shells.', 'If retail sales dip → Impacts revenue-share rent escalations.', 'Diversified / Commodity', 'hq', 'Yield Mix'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'US tech/GCC corporate expansion and global interest rates strongly shape Grade-A office leasing.', policyNote: 'Fed/local rate policy determines REIT cap rates & home affordability.', fxNote: 'Impacts global PE/REIT capital inflows into local property.', chokepointNote: 'Tight global credit widens financing spreads for developers.', mitigation: 'Low leverage, annuity commercial portfolios, and strong pre-sales collections.' },
    ],
  },

  // 31. Construction & EPC
  {
    id: 'construction-epc',
    label: 'Construction & EPC',
    strongKeywords: ['construction', 'epc', 'engineering & construction', 'infrastructure', 'roads', 'highways', 'bridges', 'railways', 'water infrastructure', 'civil construction'],
    keywords: ['infra developer', 'turnkey', 'bot', 'ham', 'metro', 'tunnel'],
    summaryNote: 'Order-book-driven execution contractor building highways, metros, power plants, water networks, and factories—sensitive to working capital, commodity spikes, and tender pacing.',
    chokepointTags: ['Government tender delays', 'Receivables / working capital', 'Fixed-price cost overruns'],
    suppliers: [
      mkSupplier('mat', 'Steel, Cement, Bitumen & Aggregates', 'Bulk Materials', 'Structural steel, RMC, bitumen, pipes & electrical cables.', 'If prices spike on fixed-price jobs → Direct EBITDA margin hit.', 'Diversified / Commodity', 'hq', 'Primary BOM'),
      mkSupplier('eq', 'Tunnel Boring, Cranes & Heavy Machinery', 'Equipment', 'TBMs, excavators, batching plants & marine piling rigs.', 'If idle or delayed → Raises fixed overhead & project penalties.', 'Dual-Source', 'global', 'Execution Asset'),
      mkSupplier('sub', 'Specialized Subcontractors & Skilled Labor', 'Workforce', 'MEP, welding, signaling & seasonal civil workforces.', 'If labor tightens → Slows milestone billing velocity.', 'Diversified / Commodity', 'hq', 'Site Delivery'),
      mkSupplier('bg', 'Banks (Performance Guarantees & LC Limits)', 'Surety / Debt', 'Non-fund bank guarantees required to bid & secure advances.', 'If credit lines tighten → Caps new order-book bid capacity.', 'Dual-Source', 'hq', 'Working Capital'),
    ],
    customers: [
      mkCustomer('gov', 'Central/State Infra Agencies & Railways', 'Public Infra', 'Highways, metros, airports, water supply & grid projects.', 'If fiscal capex slows → Primary drag on order inflow & collections.', 'Single-Source', 'hq', 'Anchor Backlog'),
      mkCustomer('pvt', 'Private Industrial, Data-Center & Power Clients', 'Private EPC', 'Turnkey factories, refineries, solar parks & commercial campuses.', 'If private capex booms → Improves margins & cash conversion.', 'Diversified / Commodity', 'hq', 'Margin Mix'),
      mkCustomer('exp', 'Overseas Sovereign Infra Contracts', 'International', 'Middle East, Africa & Asia power/grid/civil EPC projects.', 'If regional risk flares → Raises execution & payment collection risk.', 'Dual-Source', 'export', 'Export Mix'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'Moderate', why: 'Specialized TBMs, bitumen/crude inputs, and overseas EPC contracts carry global macro exposure.', policyNote: 'Sovereign budget cycles and contract escalation clauses.', fxNote: 'Overseas jobs require matching local currency costs vs. USD billing.', chokepointNote: 'Prolonged receivable/arbitration cycles tie up cash.', mitigation: 'Escalation-indexed contracts, selective bidding, and tight working-capital control.' },
    ],
  },

  // 32. Capital Goods & Industrial Engineering
  {
    id: 'capital-goods',
    label: 'Capital Goods & Industrial',
    strongKeywords: ['capital goods', 'industrial', 'heavy electrical', 'machinery', 'electrical equipment', 'automation', 'pumps', 'compressors', 'switchgear', 'cables & wires', 'engineering'],
    keywords: ['bearings', 'turbines', 'boilers', 'transformers', 'robotics', 'hvac', 'elevator'],
    summaryNote: 'Precision manufacturing enabler turning specialty metals, electronics, and engineered designs into factory automation, grid gear, cables, and industrial machinery.',
    chokepointTags: ['Copper/steel/alloy swings', 'Industrial capex cycle', 'Control-chip lead times'],
    suppliers: [
      mkSupplier('met', 'Copper, CRGO Steel, Aluminum & Castings', 'Core Metals', 'Electrical steel, copper rods, aluminum & precision forgings.', 'If copper/CRGO jumps → Swings margin on fixed-price quotes.', 'Dual-Source', 'global', 'Primary BOM'),
      mkSupplier('ctrl', 'Industrial Chips, Sensors & PLC Controls', 'Automation Tech', 'Power semiconductors, drives, sensors & embedded controllers.', 'If delayed → Traps finished machinery pending final electronics.', 'Dual-Source', 'EU', 'Tech Bottleneck'),
      mkSupplier('sub', 'Precision Sub-Assemblies & Wiring', 'Sub-Tier', 'Enclosures, castings, seals, motors & cable harnesses.', 'If constrained → Extends factory order-to-delivery cycle.', 'Diversified / Commodity', 'hq', 'Vendor Pool'),
      mkSupplier('ip', 'Parent/Partner Engineering IP & R&D', 'Design Stack', 'Proprietary turbine, switchgear, HVAC & robotics engineering.', 'If licensing terms shift → Affects royalty & export territory rights.', 'Single-Source', 'global', 'Tech Moat'),
    ],
    customers: [
      mkCustomer('ind', 'Factories, Metals, Cement & Data Centers', 'Private Capex', 'Motors, transformers, cooling, robotics & automation upgrades.', 'If manufacturing PMI cools → Slows short-cycle product orders.', 'Diversified / Commodity', 'hq', 'Core Demand'),
      mkCustomer('grid', 'Utilities, Railways & Renewable Developers', 'Infra / Grid', 'High-voltage switchgear, cables, substations & traction gear.', 'If grid spending surges → Drives multi-year backlog visibility.', 'Dual-Source', 'hq', 'Backlog Pillar'),
      mkCustomer('mro', 'Aftermarket Spares, Service & Retrofits', 'Lifecycle Service', 'High-margin spares, maintenance SLAs & efficiency upgrades.', 'If capex pauses → Stabilizes margins and cash generation.', 'Diversified / Commodity', 'hq', 'Sticky Margin'),
    ],
    primaryExternalCountries: [
      { code: 'EU', severity: 'Low', why: 'Major source of precision industrial automation, drives, and CRGO/specialty tech.', policyNote: 'Grid decarbonization & energy-efficiency mandates support demand.', fxNote: 'EUR/USD components balanced against export sales.', chokepointNote: 'Specialty electrical steel and semiconductor lead times.', mitigation: 'Localization of manufacturing and high-margin lifecycle service mix.' },
    ],
  },

  // 33. Airlines & Aviation
  {
    id: 'airlines',
    label: 'Airlines & Aviation',
    strongKeywords: ['airline', 'airlines', 'aviation', 'air transport', 'carrier', 'airway'],
    keywords: ['passenger airline', 'cargo airline', 'airport'],
    summaryNote: 'High-fixed-cost network carrier converting jet fuel, aircraft leases, engines, and airport slots into passenger seat-kilometers and cargo yields.',
    chokepointTags: ['Jet fuel (ATF) & USD leases', 'Aircraft/engine groundings', 'Pricing yield vs. capacity'],
    suppliers: [
      mkSupplier('fuel', 'Aviation Turbine Fuel (ATF / Jet Fuel)', 'Fuel Cost', 'Crude-linked jet fuel typically representing 30–40% of operating cost.', 'If oil spikes → Sharp, immediate EBITDAR margin compression.', 'Diversified / Commodity', 'global', 'Largest OpEx'),
      mkSupplier('oem', 'Aircraft OEMs & Operating Lessors', 'Fleet Supply', 'Narrowbody/widebody jets leased under USD-denominated contracts.', 'If deliveries slip → Caps capacity growth and raises wet-lease costs.', 'Single-Source', 'US', 'Fleet Gate'),
      mkSupplier('eng', 'Engine OEMs & MRO Maintenance Hubs', 'Propulsion / MRO', 'Turbofan engines, spares, shop visits & avionics sustainment.', 'If engine faults ground planes → Trims available seats (ASKs).', 'Single-Source', 'US', 'Critical Chokepoint'),
      mkSupplier('apt', 'Airports, ATC & Ground-Handling Operators', 'Slots / Fees', 'Landing/parking charges, slots, navigation & ground services.', 'If airport tariffs rise → Adds fixed per-departure cost.', 'Single-Source', 'hq', 'Infra Fee'),
      mkSupplier('crew', 'Pilots, Cabin Crew & GDS Booking Systems', 'Operations', 'Licensed flight crew, ticketing distribution & loyalty software.', 'If pilot shortages emerge → Lifts crew wage inflation.', 'Dual-Source', 'hq', 'Key Talent'),
    ],
    customers: [
      mkCustomer('dom', 'Domestic Leisure & VFR Flyers', 'Domestic Network', 'High-frequency point-to-point economy & ancillary seat/bag fees.', 'If fare wars intensify → Erodes revenue per seat-km (RASK).', 'Diversified / Commodity', 'hq', 'Core Volume'),
      mkCustomer('intl', 'International Business & Long-Haul Flyers', 'International', 'Higher-yield cross-border & connecting cabin traffic.', 'If FX/geopolitics shifts → Alters long-haul route economics.', 'Diversified / Commodity', 'export', 'Yield Driver'),
      mkCustomer('cargo', 'Belly Cargo, Mail & E-Commerce Freight', 'Cargo', 'Express electronics, pharma & parcel uplift in aircraft bellies.', 'If air-freight rates soften → Moderates incremental profit buffer.', 'Diversified / Commodity', 'global', 'Ancillary Mix'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'High', why: 'Aircraft/engine OEMs, jet-fuel benchmarks, and operating leases are predominantly USD-anchored.', policyNote: 'Airworthiness/safety directives and airspace restrictions.', fxNote: 'Unhedged USD lease + maintenance costs hurt when local currency weakens.', chokepointNote: 'Global aero-engine & narrowbody delivery delays.', mitigation: 'Fuel-efficient fleet mix, direct bookings, ancillary revenue & liquidity buffers.' },
    ],
  },

  // 34. Logistics, Freight & Shipping
  {
    id: 'logistics-shipping',
    label: 'Logistics, Freight & Shipping',
    strongKeywords: ['logistics', 'shipping', 'freight', 'courier', 'express delivery', 'rail freight', 'trucking', 'warehousing', '3pl', 'supply chain', 'maritime'],
    keywords: ['container', 'air cargo', 'cold chain', 'parcel', 'dry bulk', 'tanker'],
    summaryNote: 'Volume-and-utilization network turning trucks, vessels, warehouses, and fuel into reliable parcel, contract-logistics, and global freight-forwarding flows.',
    chokepointTags: ['Diesel/bunker fuel swings', 'Maritime/chokepoint disruptions', 'Global trade volumes'],
    suppliers: [
      mkSupplier('fuel', 'Diesel, Bunker Fuel & Electricity', 'Fuel / Energy', 'Road diesel, marine low-sulfur fuel & EV/warehouse power.', 'If fuel jumps faster than surcharges → Squeezes per-tonne margins.', 'Diversified / Commodity', 'global', 'Primary Variable'),
      mkSupplier('fleet', 'Truck OEMs, Vessels, Aircraft & Containers', 'Fleet Assets', 'Owned/leased ships, trucks, rail rakes, aircraft & pallets.', 'If charter rates swing → Directly alters fixed operating leverage.', 'Dual-Source', 'global', 'Core Asset'),
      mkSupplier('port', 'Ports, Rail Terminals, Airports & Toll Roads', 'Infrastructure', 'Berths, inland container depots (ICDs) & highway corridors.', 'If congested → Traps fleet assets and cuts monthly turns.', 'Single-Source', 'hq', 'Network Gate'),
      mkSupplier('sub', 'Attached Fleet Owners & Last-Mile Partners', 'Flex Capacity', 'Spot trucking operators & hyperlocal delivery riders.', 'If driver shortages arise → Elevates peak-season spot freight costs.', 'Diversified / Commodity', 'hq', 'Flex Pool'),
    ],
    customers: [
      mkCustomer('ecom', 'E-Commerce, Retail & FMCG Shippers', 'Parcel / Express', 'B2C parcels, D2C returns, cold-chain & store replenishment.', 'If online volumes slow → Lowers sort-center utilization.', 'Diversified / Commodity', 'hq', 'High-Freq Base'),
      mkCustomer('ind', 'Auto, Pharma, Electronics & Industrial Mfg', '3PL / Contract', 'Multi-year warehousing, JIT plant feeds & specialized freight.', 'If industrial output dips → Softens contracted pallet turns.', 'Dual-Source', 'hq', 'Sticky Margin'),
      mkCustomer('exim', 'Cross-Border Exporters & Importers', 'Forwarding', 'Ocean/air freight forwarding, customs brokerage & EXIM boxes.', 'If global container rates normalize → Compresses forwarding spreads.', 'Diversified / Commodity', 'global', 'Cyclical Upside'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'Moderate', why: 'International container, tanker, and air-cargo rates respond immediately to global trade shocks.', policyNote: 'Tariffs and emissions levies on international shipping fuel.', fxNote: 'USD-denominated freight contracts.', chokepointNote: 'Suez/Red Sea, Panama Canal, and port labor disruptions.', mitigation: 'Multi-modal asset mix, fuel pass-through clauses, and domestic 3PL focus.' },
    ],
  },

  // 35. Ports & Maritime Infrastructure
  {
    id: 'ports',
    label: 'Ports & Maritime Infrastructure',
    strongKeywords: ['port', 'ports', 'marine port', 'seaport', 'terminal operator', 'harbor', 'stevedoring'],
    keywords: ['dock', 'berth', 'cargo terminal', 'exim terminal'],
    summaryNote: 'Strategic toll-booth infrastructure monetizing multi-decade concession rights over container, coal, crude, LNG, and bulk cargo gateway volumes.',
    chokepointTags: ['EXIM trade volume cycles', 'Concession/tariff regulation', 'Weather & hinterland rail'],
    suppliers: [
      mkSupplier('crane', 'Ship-to-Shore Cranes & Terminal Handling Gear', 'Equipment', 'Gantry cranes, RTGs, dredgers & automated yard stackers.', 'If crane lead times stretch → Delays new berth capacity.', 'Dual-Source', 'CN', 'Core Capex'),
      mkSupplier('conc', 'Maritime Boards & Sovereign Concessions', 'Rights / Land', 'Long-term waterfront leases, dredging permits & tariff frameworks.', 'If lease terms revise → Alters long-run return on capital.', 'Single-Source', 'hq', 'Core Moat'),
      mkSupplier('rail', 'Dedicated Rail Corridors & Road Highways', 'Hinterland Link', 'Container/bulk evacuation links to industrial inland hubs.', 'If bottlenecked → Caps practical throughput below quay capacity.', 'Dual-Source', 'hq', 'Evacuation Gate'),
      mkSupplier('pwr', 'Shore Power, Marine Fuel & Automation IT', 'Operations', 'Terminal operating systems (TOS), tugs & electrified yard power.', 'If outages hit → Disrupts vessel turnaround SLAs.', 'Dual-Source', 'global', 'Ops Stack'),
    ],
    customers: [
      mkCustomer('line', 'Global Container Shipping Lines', 'Container Cargo', 'Scheduled liner calls carrying manufactured EXIM containers.', 'If global trade slows → Moderates TEU container throughput.', 'Diversified / Commodity', 'global', 'High-Yield Cargo'),
      mkCustomer('bulk', 'Power, Steel, Cement & Agri Bulk Importers', 'Dry Bulk', 'Thermal/coking coal, iron ore, fertilizers & grain vessels.', 'If domestic mining substitutes → Shifts coal import mix.', 'Dual-Source', 'hq', 'Base Volume'),
      mkCustomer('liq', 'Refineries, LNG & Chemical Tankers', 'Liquid / Gas', 'Crude SPM berths, LNG jetties & coastal petrochemical tanks.', 'If refinery utilization dips → Modest liquid volume variance.', 'Dual-Source', 'hq', 'Sticky Margin'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major source of gantry/RTG port cranes and anchor origin of global container trade.', policyNote: 'Crane cybersecurity/tariff rules and shifting global trade lanes.', fxNote: 'Marine/EXIM tariffs often benchmark USD rates.', chokepointNote: 'Maritime route diversions reshuffle hub vs. feeder volumes.', mitigation: 'Diversified cargo mix (containers + bulk + liquids) and integrated rail/ICD links.' },
    ],
  },

  // 36. Media, Entertainment & Gaming
  {
    id: 'media-entertainment',
    label: 'Media, Entertainment & Gaming',
    strongKeywords: ['media', 'entertainment', 'broadcasting', 'streaming', 'multiplex', 'cinema', 'film', 'gaming', 'music', 'publishing', 'radio'],
    keywords: ['ott', 'sports rights', 'tv channel', 'studio', 'concert'],
    summaryNote: 'IP-driven attention business turning content production, sports/music rights, and distribution platforms into advertising, theatrical, and recurring subscription revenue.',
    chokepointTags: ['Content/sports rights inflation', 'Ad spend cyclicality', 'Subscriber churn'],
    suppliers: [
      mkSupplier('ip', 'Studios, Creators, Sports Leagues & Labels', 'Content / IP', 'Films, originals, live sports broadcast rights & music catalogs.', 'If rights auctions overheat → Compresses EBITDA despite high reach.', 'Single-Source', 'global', 'Primary Cost'),
      mkSupplier('dist', 'OTT Platforms, App Stores, Cable & DTH', 'Distribution', 'Streaming gateways, mobile app stores & broadcast operators.', 'If gateway fees persist → Lowers net subscription realization.', 'Dual-Source', 'US', 'Delivery Gate'),
      mkSupplier('tech', 'CDN, Cloud Video & Gaming Engines', 'Tech Stack', 'Low-latency video delivery, DRM piracy guards & game engines.', 'If live-stream surges → Elevates peak CDN bandwidth bills.', 'Dual-Source', 'US', 'Infra Cost'),
      mkSupplier('venue', 'Mall Multiplex Real Estate & Production Crews', 'Venues / Sets', 'Theater screens, concessions supply & VFX/shooting crews.', 'If slate gaps occur → Fixed lease drag hits quarterly profits.', 'Diversified / Commodity', 'hq', 'Fixed Base'),
    ],
    customers: [
      mkCustomer('ads', 'Brand & Performance Advertisers', 'Ad Sales', 'Connected-TV, live sports, cinema & digital ad inventory.', 'If consumer ad budgets pull back → Sharp margin swing.', 'Diversified / Commodity', 'hq', 'Cyclical Engine'),
      mkCustomer('sub', 'Paid OTT, Cable, Music & Gaming Subscribers', 'Subscriptions', 'Recurring memberships, in-app purchases & season passes.', 'If churn rises → Lengthens content amortization payback.', 'Diversified / Commodity', 'global', 'Recurring Base'),
      mkCustomer('tkt', 'Box-Office Audiences & Live Events', 'Direct Ticket', 'Movie tickets, F&B concessions, concerts & IP merchandising.', 'If hit pipeline lags → Creates lumpy quarterly attendance.', 'Diversified / Commodity', 'hq', 'Event Driven'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Low', why: 'Major global studio slate, gaming/streaming benchmarks, and app-store distribution rules.', policyNote: 'App-store commissions, copyright/AI-training law & regional content quotas.', fxNote: 'Global rights licensing priced primarily in USD.', chokepointNote: 'Production strikes or delayed marquee tentpole releases.', mitigation: 'Multi-language regional IP library, live sports anchors, and disciplined content budgets.' },
    ],
  },

  // 37. Hotels, Travel & Hospitality
  {
    id: 'hotels-hospitality',
    label: 'Hotels, Travel & Hospitality',
    strongKeywords: ['hotel', 'hotels', 'hospitality', 'resorts', 'travel', 'tourism', 'restaurant', 'qsr', 'food service', 'quick service'],
    keywords: ['dining', 'cafe', 'casino', 'cruise', 'booking'],
    summaryNote: 'High-operating-leverage service franchise converting prime real estate, F&B inputs, and hospitality teams into room RevPAR, dining sales, and asset-light management fees.',
    chokepointTags: ['Occupancy & ADR cycles', 'Real-estate lease/staff costs', 'Food/dairy inflation'],
    suppliers: [
      mkSupplier('re', 'Owned/Leased Properties & Franchise Owners', 'Real Estate', 'Prime city hotels, resorts, mall kiosks & restaurant footprints.', 'If leases exceed RevPAR growth → Fixed cost drag during slow seasons.', 'Diversified / Commodity', 'hq', 'Primary Asset'),
      mkSupplier('fb', 'Food, Dairy, Produce & Beverage Suppliers', 'F&B Inputs', 'Fresh ingredients, cheeses, coffee, poultry & packaging boxes.', 'If food inflation spikes → Trims restaurant & banquet gross margins.', 'Diversified / Commodity', 'hq', 'Variable Cost'),
      mkSupplier('ota', 'OTAs, Food Aggregators & Booking Tech', 'Distribution', 'Online travel agencies, delivery apps & PMS/loyalty engines.', 'If platform commissions jump → Squeezes net room/order yields.', 'Dual-Source', 'global', 'Channel Tax'),
      mkSupplier('stf', 'Hospitality Staff, Chefs & Store Utilities', 'Operations', 'Skilled service teams, HVAC electricity & linen/laundry.', 'If wage/power rises → Nudges breakeven occupancy higher.', 'Diversified / Commodity', 'hq', 'Fixed OpEx'),
    ],
    customers: [
      mkCustomer('corp', 'Corporate Travelers, MICE & Weddings', 'High-Yield', 'Weekday business travel, conferences & destination weddings.', 'If corporate travel slows → Softens peak-margin mid-week ADR.', 'Diversified / Commodity', 'hq', 'Core Yield'),
      mkCustomer('leis', 'Domestic Leisure & Inbound Tourists', 'Leisure / QSR', 'Weekend getaways, holiday travel & everyday dining orders.', 'If discretionary spend dips → Moderates occupancy & SSSG.', 'Diversified / Commodity', 'global', 'Volume Base'),
      mkCustomer('mgmt', 'Asset-Light Management / Franchise Fees', 'Fee Mix', 'Recurring royalty/management fees on third-party hotel/store units.', 'If pipeline scales → Elevates consolidated margins & ROCE.', 'Diversified / Commodity', 'hq', 'Capital-Light'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'Low', why: 'Inbound international tourism, global OTA commissions, and aviation connectivity influence peak yields.', policyNote: 'Visa facilitation, liquor/GST taxes & local zoning.', fxNote: 'Stronger foreign currencies attract inbound luxury spend.', chokepointNote: 'Airfare spikes or regional health/weather disruptions.', mitigation: 'Shift growth toward asset-light managed hotels, direct loyalty bookings & F&B.' },
    ],
  },

  // 38. Consumer Durables & Appliances
  {
    id: 'consumer-durables',
    label: 'Consumer Durables & Appliances',
    strongKeywords: ['consumer durables', 'appliances', 'air conditioner', 'refrigerator', 'washing machine', 'home appliances', 'consumer electronics', 'lighting', 'fans', 'kitchen'],
    keywords: ['ac', 'hvac', 'tv', 'wearables', 'wires & cables', 'electricals'],
    summaryNote: 'Brand-and-distribution consumer hardware firm converting compressors, copper, PCBs, and plastics into ACs, appliances, fans, and home electronics.',
    chokepointTags: ['Compressor & PCB imports', 'Summer/festive seasonality', 'Copper/aluminum inflation'],
    suppliers: [
      mkSupplier('comp', 'Compressors, Motors & Control PCBs', 'Core Modules', 'Inverter compressors, BLDC motors & smart-appliance PCBs.', 'If import duties/shortages hit → Halts peak-season AC assembly.', 'Dual-Source', 'CN', 'Import Chokepoint'),
      mkSupplier('met', 'Copper, Aluminum, Steel & ABS Plastics', 'Raw Materials', 'Condenser coils, galvanized cabinets & molded polymer shells.', 'If copper/resin jumps → Compresses gross margin before price hikes.', 'Diversified / Commodity', 'global', 'BOM Driver'),
      mkSupplier('disp', 'Display Panels, Sensors & Battery Cells', 'Electronics', 'TV LED/OLED panels, audio drivers & smart sensors.', 'If panel prices rally → Squeezes television/electronics margins.', 'Dual-Source', 'KR', 'Tech Input'),
      mkSupplier('ems', 'Contract Assemblers & Festive Warehousing', 'Fulfillment', 'Third-party assembly lines & seasonal regional distribution.', 'If summer spikes suddenly → Logistics stockouts lose peak sales.', 'Diversified / Commodity', 'hq', 'Peak Capacity'),
    ],
    customers: [
      mkCustomer('ret', 'Multi-Brand Dealers & Specialty Chains', 'Retail Channel', 'Offline electronics chains, regional dealers & modern retail.', 'If consumer financing tightens → Softens big-ticket upgrade demand.', 'Diversified / Commodity', 'hq', 'Volume Anchor'),
      mkCustomer('ecom', 'E-Commerce Marketplaces & D2C Stores', 'Online Mix', 'Direct online promotions driving festive & Tier 2/3 reach.', 'If price discounting flares → Pressures brand realization.', 'Dual-Source', 'hq', 'Fast Growth'),
      mkCustomer('b2b', 'Real Estate & Commercial HVAC Projects', 'Commercial', 'Central AC, lighting & appliances bundled into new builds.', 'If commercial capex holds → Cushions weather-driven retail swings.', 'Diversified / Commodity', 'hq', 'B2B Buffer'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'Moderate', why: 'Major source of inverter compressors, PCB controllers, and sub-assemblies.', policyNote: 'Domestic quality certification (BIS) & PLI localization incentives.', fxNote: 'USD-invoiced imports sensitive to local currency swings.', chokepointNote: 'Seasonal pre-summer import bottlenecks.', mitigation: 'Backward integration into domestic compressor, coil, and plastic molding plants.' },
    ],
  },

  // 39. Agriculture & Food Processing
  {
    id: 'agriculture-food',
    label: 'Agriculture & Food Processing',
    strongKeywords: ['agriculture', 'food processing', 'sugar', 'tea', 'coffee', 'rice', 'flour', 'edible oil', 'aquaculture', 'shrimp', 'poultry', 'dairy', 'agri'],
    keywords: ['grains', 'spices', 'beverages', 'ethanol', 'seafood', 'feed'],
    summaryNote: 'Farm-to-shelf processor balancing weather-sensitive crop procurement, cold-chain storage, and government trade policy into staple foods, ethanol, and exports.',
    chokepointTags: ['Monsoon & crop yields', 'Export bans / MSP floors', 'Cold-chain & shelf life'],
    suppliers: [
      mkSupplier('farm', 'Farmers, Mandis & Contract Grower Pools', 'Agri Supply', 'Raw cane, paddy, milk, coffee/tea leaf, feed grains & oilseeds.', 'If droughts/floods occur → Lifts raw procurement cost sharply.', 'Diversified / Commodity', 'hq', 'Primary Input'),
      mkSupplier('feed', 'Animal Feed, Seeds & Agro-Vet Inputs', 'Farm Inputs', 'Soy/corn meal, hatching stock & crop-nutrition support.', 'If global grain rallies → Compresses poultry/dairy/aqua spreads.', 'Diversified / Commodity', 'global', 'Feed Cost'),
      mkSupplier('cold', 'Cold Storage, Silos & Processing Plants', 'Processing', 'Dehydration, milling, pasteurizing, freezing & bio-distilleries.', 'If power fails → High spoilage risk on perishable inventory.', 'Dual-Source', 'hq', 'Asset Base'),
      mkSupplier('pkg', 'Food-Grade Cans, Pouches, Tetra & Freight', 'Packaging', 'Aseptic cartons, vacuum packs & refrigerated container trucking.', 'If reefer freight spikes → Hurts seafood/produce export margins.', 'Diversified / Commodity', 'hq', 'Transit Layer'),
    ],
    customers: [
      mkCustomer('dom', 'Domestic Grocery, Retail & HORECA', 'Domestic Food', 'Branded staples, dairy, oils, frozen foods & bakery inputs.', 'If food inflation climbs → Moderates discretionary SKU upgrades.', 'Diversified / Commodity', 'hq', 'Core Base'),
      mkCustomer('exp', 'Global Food Importers (US / EU / Middle East)', 'Exports', 'Basmati rice, shrimp, spices, coffee & processed food exports.', 'If export curbs or anti-dumping hit → Sudden revenue shock.', 'Dual-Source', 'export', 'Export Channel'),
      mkCustomer('bio', 'Fuel Blenders & Industrial Buyers (Ethanol)', 'Biofuel / B2B', 'Government-mandated ethanol & starch/ingredient off-take.', 'If diversion caps tighten → Directly shifts sugar mill earnings.', 'Single-Source', 'hq', 'Policy Line'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Major export destination for processed seafood/spices and benchmark for global grain prices.', policyNote: 'Anti-dumping/countervailing duties and FDA import inspections.', fxNote: 'USD export pricing buffers local cost inflation.', chokepointNote: 'Refrigerated container availability for perishable exports.', mitigation: 'Multi-market exports, branded retail shift, and value-added ethanol/ingredients.' },
    ],
  },

  // 40. Electronics Manufacturing (EMS)
  {
    id: 'electronics-ems',
    label: 'Electronics & EMS',
    strongKeywords: ['ems', 'electronics manufacturing', 'pcb', 'printed circuit', 'electronic components', 'contract electronics', 'consumer electronics mfg', 'hardware manufacturing'],
    keywords: ['pcba', 'smt', 'box build', 'mobile assembly', 'smart meter', 'telecom hardware'],
    summaryNote: 'Thin-margin high-turn assembly partner converting imported semiconductors, bare PCBs, and displays into smartphones, telecom gear, EV controllers, and industrial electronics.',
    chokepointTags: ['Imported chip/PCB reliance', 'Customer concentration', 'PLI/tariff rules'],
    suppliers: [
      mkSupplier('semi', 'Semiconductors, MCUs & Active Components', 'Silicon Inputs', 'SoCs, power ICs, memory & RF chips imported from global hubs.', 'If allocation tightens → Halts finished box-build assembly lines.', 'Single-Source', 'TW', 'Critical Import'),
      mkSupplier('pcb', 'Multi-Layer PCBs, Passives & Connectors', 'Board Inputs', 'Bare boards, MLCC capacitors, resistors & precision connectors.', 'If logistics delay → Leaves WIP inventory stalled on shop floors.', 'Dual-Source', 'CN', 'Primary BOM'),
      mkSupplier('disp', 'Displays, Enclosures, Batteries & Optics', 'Sub-Assemblies', 'LCD/OLED screens, CNC metal frames, camera modules & packs.', 'If tariffed → Alters landed assembly competitiveness.', 'Dual-Source', 'KR', 'High-Value BOM'),
      mkSupplier('smt', 'SMT Pick-and-Place & Automated Test Lines', 'Equipment', 'Surface-mount machines, X-ray inspection & cleanroom tooling.', 'If delayed → Slows new customer onboarding ramps.', 'Dual-Source', 'JP', 'Capex Line'),
    ],
    customers: [
      mkCustomer('mob', 'Smartphone, Laptop & Wearable Brands', 'Consumer OEMs', 'High-volume final assembly & precision casings.', 'If anchor brand shifts volume → Swings factory utilization sharply.', 'Dual-Source', 'global', 'Volume Anchor'),
      mkCustomer('ind', 'Auto/EV, Telecom, Defense & Smart Grid', 'Industrial / B2B', 'Higher-margin PCBA & box builds for industrial/defense OEMs.', 'If B2B share grows → Structurally lifts EBITDA margins & stickiness.', 'Dual-Source', 'hq', 'Margin Pillar'),
      mkCustomer('exp', 'Export-Bound Global Supply Chains (China+1)', 'Exports', 'Finished electronics exported to US & European markets.', 'If tariff differentials close → Tests cost parity vs. peer hubs.', 'Dual-Source', 'export', 'Growth Driver'),
    ],
    primaryExternalCountries: [
      { code: 'CN', severity: 'High', why: 'Major source of bare PCBs, passives, molds, enclosures, and component tooling.', policyNote: 'Import duties, visa/specialist access, and PLI value-addition milestones.', fxNote: 'Thin assembly margins make FX pass-through clauses essential.', chokepointNote: 'Dependence on East Asian component ecosystems.', mitigation: 'Backward integration into PCB, enclosure, and display-module manufacturing.' },
      { code: 'TW', severity: 'Moderate', why: 'Primary origin of logic chips, camera/RF silicon, and OEM design ecosystems.', policyNote: 'Global electronics export-control and geopolitical monitoring.', fxNote: 'USD-indexed component pass-through.', chokepointNote: 'Concentrated wafer & packaging nodes.', mitigation: 'Customer-owned inventory models and multi-segment B2B diversification.' },
    ],
  },

  // 41. Medical Devices & Life Sciences Tools
  {
    id: 'medical-devices',
    label: 'Medical Devices & MedTech',
    strongKeywords: ['medical device', 'medical devices', 'medtech', 'diagnostic equipment', 'surgical', 'implants', 'life sciences tools', 'healthcare equipment'],
    keywords: ['stent', 'catheter', 'imaging', 'orthopedic', 'pacemaker'],
    summaryNote: 'Precision regulated hardware franchise blending biocompatible materials, sensors, and R&D into sticky hospital capital systems and recurring single-use consumables.',
    chokepointTags: ['FDA/MDR approval timelines', 'Sterilization & precision parts', 'Hospital capex cycles'],
    suppliers: [
      mkSupplier('bio', 'Medical-Grade Polymers, Metals & Glass', 'Biomaterials', 'Titanium, nitinol, surgical steel & biocompatible resins.', 'If qualified source halts → Long regulatory re-validation lag.', 'Single-Source', 'US', 'Critical Input'),
      mkSupplier('elec', 'Precision Sensors, Optics & Micro-Chips', 'Electronics', 'Medical imaging detectors, ASICs & wireless telemetry modules.', 'If tight → Extends diagnostic system delivery lead times.', 'Dual-Source', 'JP', 'Core Subsystem'),
      mkSupplier('ster', 'Sterilization, Cleanroom & Contract Assembly', 'Compliance', 'EtO/gamma sterilization, ISO-class packaging & labeling.', 'If shut by regulators → Temporarily interrupts sterile SKU releases.', 'Dual-Source', 'hq', 'Regulatory Gate'),
    ],
    customers: [
      mkCustomer('hosp', 'Hospital Chains, Surgeons & Diagnostic Labs', 'Acute Care', 'Capital systems plus recurring single-use surgical consumables.', 'If elective surgeries grow → Sustains high-margin recurring kits.', 'Diversified / Commodity', 'hq', 'Core Base'),
      mkCustomer('dist', 'Global MedTech Distributors & OEMs', 'Exports', 'Contract-manufactured disposables & branded international lines.', 'If tender rules shift → Moderates distributor order velocity.', 'Dual-Source', 'export', 'Export Growth'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Moderate', why: 'Largest global MedTech reimbursement market and source of precision biomaterials.', policyNote: 'FDA 510(k)/PMA clearances and EU MDR compliance hurdles.', fxNote: 'USD revenue exposure with specialized import parts.', chokepointNote: 'Strict sole-source regulatory lock-in on approved raw materials.', mitigation: 'Recurring disposable revenue model and dual-qualified sterilization sites.' },
    ],
  },

  // 42. Paper, Packaging & Containers
  {
    id: 'paper-packaging',
    label: 'Paper, Packaging & Containers',
    strongKeywords: ['paper', 'packaging', 'corrugated', 'carton', 'plastic packaging', 'flexible packaging', 'glass bottle', 'container', 'pulp'],
    keywords: ['kraft', 'bopp', 'pet bottle', 'tinplate', 'labels'],
    summaryNote: 'Derived-demand packaging supplier converting wood pulp, wastepaper, polymers, and glass sand into protective containers for FMCG, pharma, e-commerce, and beverages.',
    chokepointTags: ['Pulp/resin/wastepaper volatility', 'Global capacity additions', 'Plastic sustainability rules'],
    suppliers: [
      mkSupplier('pulp', 'Wood Pulp, Recovered Paper & Bamboo/Agro', 'Fiber Input', 'Virgin bleached pulp, OCC wastepaper & domestic agro-fiber.', 'If global pulp spikes → Compresses short-term board margins.', 'Dual-Source', 'global', 'Primary Input'),
      mkSupplier('poly', 'PE/PP/PET Resins & Aluminum Foil', 'Polymer / Metal', 'Extrusion resins, barrier films & pharma-grade aluminum foil.', 'If crude/aluminum rallies → Swings flexible film spreads.', 'Diversified / Commodity', 'hq', 'Feedstock'),
      mkSupplier('pwr', 'Steam, Grid Power & Process Water', 'Utilities', 'Continuous boilers, drying energy & chemical recovery units.', 'If coal/power spikes → Lifts per-tonne conversion cost.', 'Dual-Source', 'hq', 'Energy Cost'),
    ],
    customers: [
      mkCustomer('fmcg', 'FMCG, Food, Beverage & Dairy Brands', 'Consumer Base', 'Folding cartons, aseptic packs, glass bottles & flexible pouches.', 'If staple volumes hold → Anchors steady plant utilization.', 'Diversified / Commodity', 'hq', 'Volume Anchor'),
      mkCustomer('pharma', 'Pharma Blisters, Labels & Sterile Packs', 'Regulated Mix', 'Compliance-grade cartons, foil strips & inserts.', 'If pharma exports rise → Higher-margin, stickier customer mix.', 'Dual-Source', 'hq', 'Sticky Margin'),
      mkCustomer('ecom', 'E-Commerce & Export Shippers', 'Corrugated', 'Shipping boxes, mailers & heavy-duty industrial cartons.', 'If retail sales dip → Softens kraft paper demand.', 'Diversified / Commodity', 'hq', 'Growth Channel'),
    ],
    primaryExternalCountries: [
      { code: 'GL', severity: 'Low', why: 'Virgin pulp, wastepaper, and petrochemical resins clear in global commodity markets.', policyNote: 'Extended Producer Responsibility (EPR) and single-use plastic bans.', fxNote: 'USD-linked pulp/resin imports require formula pricing.', chokepointNote: 'Maritime container costs affect recycled fiber imports.', mitigation: 'Shift mix toward recyclable mono-materials, paperboard & pharma packaging.' },
    ],
  },

  // 43. Diversified / General Enterprise (Universal fallback — guarantees 100% stock coverage)
  {
    id: 'diversified-general',
    label: 'Diversified Enterprise',
    strongKeywords: [],
    keywords: [],
    summaryNote: 'General industry value-chain model applied when a stock’s classification spans multiple lines or is unmapped. Represents typical upstream inputs and revenue channels without inferring specific vendor contracts.',
    chokepointTags: ['Input cost inflation', 'FX & interest rates', 'Domestic vs. export demand'],
    suppliers: [
      mkSupplier('mat', 'Raw Materials, Components & Core Inputs', 'Core Inputs', 'Primary physical materials, commodities, or domain inputs used in operations.', 'If input inflation spikes → Tests gross margin until pricing resets.', 'Diversified / Commodity', 'hq', 'Primary Cost'),
      mkSupplier('tech', 'IT Systems, Cloud & Industrial Equipment', 'Tech / Capex', 'Enterprise software, automation equipment & maintenance spares.', 'If disrupted → Slows operational efficiency and delivery SLAs.', 'Dual-Source', 'global', 'Enabler'),
      mkSupplier('tal', 'Skilled Workforce & Specialized Partners', 'Human Capital', 'Domain employees, contractors & specialized professional services.', 'If wage inflation accelerates → Lifts recurring operating expenses.', 'Diversified / Commodity', 'hq', 'Talent Base'),
      mkSupplier('log', 'Energy, Logistics & Distribution Networks', 'Operations', 'Power, fuel, freight carriers & regional warehousing.', 'If freight/energy jumps → Raises delivered cost to serve.', 'Diversified / Commodity', 'hq', 'Utility & Freight'),
      mkSupplier('fin', 'Banking, Credit & Capital Markets', 'Capital', 'Working-capital lines, term debt & trade-finance facilities.', 'If interest rates rise → Increases financing expense on leverage.', 'Dual-Source', 'hq', 'Funding Base'),
    ],
    customers: [
      mkCustomer('dom', 'Domestic Retail & Consumer Customers', 'Domestic Channel', 'Core products or services sold inside the company’s home market.', 'If domestic consumption softens → Primary drag on top-line volume.', 'Diversified / Commodity', 'hq', 'Home Market'),
      mkCustomer('b2b', 'Enterprise, Institutional & Industrial Buyers', 'B2B Channel', 'Longer-cycle commercial contracts, wholesale & partner distribution.', 'If corporate capex slows → Delays contract renewals & order flow.', 'Diversified / Commodity', 'hq', 'Commercial Mix'),
      mkCustomer('exp', 'International Export & Cross-Border Markets', 'Export Channel', 'Goods/services sold across regional or global trading partners.', 'If global demand/tariffs shift → Swings international growth contribution.', 'Diversified / Commodity', 'export', 'Global Mix'),
      mkCustomer('svc', 'Recurring Services, Aftermarket & Subscriptions', 'Recurring Mix', 'Repeat maintenance, consumables, fees or annuity relationships.', 'If recurring share expands → Smooths earnings across macro cycles.', 'Diversified / Commodity', 'hq', 'Stability Line'),
    ],
    primaryExternalCountries: [
      { code: 'US', severity: 'Low', why: 'Global demand conditions, USD rates, and trade policies influence cross-border capital and input prices.', policyNote: 'Evolving tariff schedules and macro interest-rate policy.', fxNote: 'USD strength affects imported commodities and overseas revenue.', chokepointNote: 'Broad global shipping and energy benchmarks.', mitigation: 'Balanced domestic vs. export mix, cost flexibility, and prudent balance-sheet leverage.' },
    ],
  },
];

export interface IndustryMatchInput {
  sector?: string | null;
  industry?: string | null;
  macroSector?: string | null;
  basicIndustry?: string | null;
  companyName?: string | null;
  description?: string | null;
}

export function getIndustryBlueprintCount(): number {
  return INDUSTRY_BLUEPRINTS.length;
}

export function getAllIndustryBlueprintIds(): string[] {
  return INDUSTRY_BLUEPRINTS.map((b) => b.id);
}

/**
 * Scored fuzzy matcher mapping any Indian or global stock's metadata
 * to its closest Industry Blueprint. Guaranteed to always return a blueprint.
 */
export function matchIndustryBlueprint(input: IndustryMatchInput): {
  blueprint: IndustryBlueprint;
  matchedOn: string;
} {
  const fields: Array<{ text: string; weight: number }> = [
    { text: (input.basicIndustry ?? '').toLowerCase(), weight: 4 },
    { text: (input.industry ?? '').toLowerCase(), weight: 3.5 },
    { text: (input.sector ?? '').toLowerCase(), weight: 2.2 },
    { text: (input.macroSector ?? '').toLowerCase(), weight: 1.3 },
    { text: (input.companyName ?? '').toLowerCase(), weight: 0.9 },
    { text: (input.description ?? '').toLowerCase().slice(0, 320), weight: 0.4 },
  ].filter((f) => f.text.trim().length > 0);

  let bestBlueprint = INDUSTRY_BLUEPRINTS[INDUSTRY_BLUEPRINTS.length - 1];
  let bestScore = 0;

  for (const bp of INDUSTRY_BLUEPRINTS) {
    if (bp.id === 'diversified-general') continue;
    let score = 0;

    for (const field of fields) {
      for (const kw of bp.strongKeywords) {
        if (field.text.includes(kw)) {
          score += (kw.length >= 10 ? 5 : 4) * field.weight;
        }
      }
      for (const kw of bp.keywords) {
        if (field.text.includes(kw)) {
          score += 2 * field.weight;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestBlueprint = bp;
    }
  }

  const matchedOn =
    input.industry?.trim() ||
    input.basicIndustry?.trim() ||
    input.sector?.trim() ||
    bestBlueprint.label;

  return { blueprint: bestBlueprint, matchedOn };
}

function resolveScopeCountry(
  scope: BlueprintNodeTemplate['countryScope'],
  hqCode: string
): CountryMeta {
  if (scope === 'hq') return COUNTRY_DIRECTORY[hqCode] ?? COUNTRY_DIRECTORY.GL;
  if (scope === 'export') {
    if (hqCode === 'IN') return COUNTRY_DIRECTORY.US;
    if (hqCode === 'US') return COUNTRY_DIRECTORY.EU;
    if (hqCode === 'EU' || hqCode === 'DE' || hqCode === 'FR' || hqCode === 'GB') return COUNTRY_DIRECTORY.US;
    return COUNTRY_DIRECTORY.GL;
  }
  if (scope === 'global') return COUNTRY_DIRECTORY.GL;
  return COUNTRY_DIRECTORY[scope] ?? COUNTRY_DIRECTORY.GL;
}

/**
 * Generates a realistic, strictly honest Bronze-tier Industry Model `SupplyChainProfile`
 * tailored dynamically to the stock's HQ country and industry classification.
 */
export function buildIndustryValueChainProfile(params: {
  symbol: string;
  companyName: string;
  country?: string | null;
  sector?: string | null;
  industry?: string | null;
  macroSector?: string | null;
  basicIndustry?: string | null;
  description?: string | null;
}): SupplyChainProfile {
  const cleanSymbol = params.symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '') || 'EQUITY';
  const hqCode = normalizeCountryCode(params.country);
  const hqMeta = COUNTRY_DIRECTORY[hqCode] ?? COUNTRY_DIRECTORY.GL;
  const { blueprint, matchedOn } = matchIndustryBlueprint(params);

  const sourceLabel = `NorthMan ${blueprint.label} Blueprint`;

  const buildNode = (tpl: BlueprintNodeTemplate, role: 'supplier' | 'customer'): SupplyChainNode => {
    const cMeta = resolveScopeCountry(tpl.countryScope, hqCode);
    return {
      id: `bp-${cleanSymbol.toLowerCase()}-${role}-${tpl.key}`,
      name: tpl.name,
      country: cMeta.name,
      countryCode: cMeta.code,
      role,
      category: tpl.category,
      relationshipType: role === 'supplier' ? 'Input Category' : 'Revenue Channel',
      whatIsTraded: tpl.whatIsTraded,
      substitutability: tpl.substitutability,
      impactLine: tpl.impactLine,
      exposurePct: null,
      exposureLabel: tpl.exposureLabel,
      basis: 'qualitative',
      primaryGraph: true,
      source: sourceLabel,
      period: 'Model',
      note: tpl.note,
    };
  };

  const nodes: SupplyChainNode[] = [
    ...blueprint.suppliers.slice(0, 6).map((s) => buildNode(s, 'supplier')),
    ...blueprint.customers.slice(0, 6).map((c) => buildNode(c, 'customer')),
  ];

  // Dynamically build Country Risk entries: HQ country + blueprint's primary external trade nodes
  const countryRiskMap = new Map<string, CountryRiskDetail>();

  // 1. HQ Country baseline tailored to industry chokepoints
  countryRiskMap.set(hqMeta.code, {
    countryCode: hqMeta.code,
    countryName: hqMeta.name,
    flag: hqMeta.code,
    severity: 'Moderate',
    ...(hqMeta.economiaSlug ? { economiaSlug: hqMeta.economiaSlug } : {}),
    whyExposed: [
      `Primary HQ & operating base for ${params.companyName} (${blueprint.label}).`,
      `Key sector watchpoints: ${blueprint.chokepointTags.join(', ')}.`,
    ],
    riskVectors: [
      { label: 'Policy / Tariff / Export Control', level: 'Moderate', note: hqMeta.defaultPolicy },
      { label: 'FX / Currency', level: hqMeta.code === 'US' ? 'Low' : 'Moderate', note: hqMeta.defaultFx },
      { label: 'Delivery / Chokepoint', level: 'Low', note: hqMeta.defaultDelivery },
    ] satisfies CountryRiskVector[],
    mitigation: 'Diversified vendor pools, formula-based cost pass-throughs, and balanced funding structures typical of sector leaders.',
    source: sourceLabel,
    period: 'Industry Model',
  });

  // 2. Add external countries referenced by the blueprint
  for (const ext of blueprint.primaryExternalCountries) {
    if (ext.code === hqMeta.code || countryRiskMap.has(ext.code)) continue;
    const extMeta = COUNTRY_DIRECTORY[ext.code] ?? COUNTRY_DIRECTORY.GL;
    countryRiskMap.set(extMeta.code, {
      countryCode: extMeta.code,
      countryName: extMeta.name,
      flag: extMeta.code,
      severity: ext.severity,
      ...(extMeta.economiaSlug ? { economiaSlug: extMeta.economiaSlug } : {}),
      whyExposed: [ext.why],
      riskVectors: [
        { label: 'Policy / Tariff / Export Control', level: ext.severity, note: ext.policyNote },
        { label: 'FX / Currency', level: 'Moderate', note: ext.fxNote },
        { label: 'Delivery / Chokepoint', level: ext.severity, note: ext.chokepointNote },
      ],
      mitigation: ext.mitigation,
      source: sourceLabel,
      period: 'Industry Model',
    });
  }

  // 3. Ensure every non-GL country present on blueprint nodes has a clean Country Risk entry
  for (const n of nodes) {
    if (n.countryCode === 'GL' || countryRiskMap.has(n.countryCode)) continue;
    const cMeta = COUNTRY_DIRECTORY[n.countryCode];
    if (!cMeta) continue;
    countryRiskMap.set(cMeta.code, {
      countryCode: cMeta.code,
      countryName: cMeta.name,
      flag: cMeta.code,
      severity: n.substitutability === 'Single-Source' ? 'High' : 'Moderate',
      ...(cMeta.economiaSlug ? { economiaSlug: cMeta.economiaSlug } : {}),
      whyExposed: [
        `Typical ${blueprint.label.toLowerCase()} exposure linked to ${n.name.toLowerCase()}.`,
      ],
      riskVectors: [
        { label: 'Policy / Tariff / Export Control', level: n.substitutability === 'Single-Source' ? 'High' : 'Moderate', note: cMeta.defaultPolicy },
        { label: 'FX / Currency', level: 'Moderate', note: cMeta.defaultFx },
        { label: 'Delivery / Chokepoint', level: n.substitutability === 'Single-Source' ? 'Moderate' : 'Low', note: cMeta.defaultDelivery },
      ],
      mitigation: 'Monitor exact geographic revenue/supplier disclosures in company Annual Reports or Form 10-K/20-F.',
      source: sourceLabel,
      period: 'Industry Model',
    });
  }

  return {
    symbol: cleanSymbol,
    companyName: params.companyName,
    country: hqMeta.name,
    sectorLabel: blueprint.label,
    tier: 'bronze',
    tierBadgeLabel: 'Industry Model',
    blueprintId: blueprint.id,
    matchReason: `Matched "${blueprint.label}" blueprint from ${matchedOn} (${hqMeta.name} HQ)`,
    primarySource: `NorthMan Industry Blueprint Library · ${blueprint.label}`,
    reportingPeriod: 'Model',
    summaryNote: `${blueprint.summaryNote} This is a Bronze-tier industry model built from ${params.companyName}'s real sector/industry/country classification — generic input and channel categories are shown rather than inferred named company contracts.`,
    nodes,
    countryRisks: Array.from(countryRiskMap.values()),
  };
}
