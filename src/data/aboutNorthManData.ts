export interface UdyamNicCode {
  code: string;
  description: string;
}

export const NORTHMAN_ORGANIZATION_FACTS = {
  enterpriseName: 'NorthMan Analytics',
  websiteUrl: 'https://northmananalytics.in',
  tagline: 'Clarity. Intelligence. Execution.',
  founder: {
    name: 'Manas Shukla',
    role: 'Founder & Developer',
    profilePath: '/founder',
    entityFragment: '/founder#person',
    statement: 'Manas Shukla is the Founder & Developer of NorthMan Analytics.',
    summary:
      'Manas Shukla founded, designed, and built NorthMan Analytics to bring disciplined market research, multi-asset intelligence, and clear financial education into a unified web terminal.',
  },
  udyamRegistrationNumber: 'UDYAM-MH-17-0267029',
  enterpriseType: 'Micro Enterprise (MSME)',
  classificationYear: '2026–27',
  classificationDate: '9 December 2026',
  majorActivity: 'Services',
  commencementDate: '10 December 2025',
  udyamRegistrationDate: '9 December 2026',
  commencementIso: '2025-12-10',
  registeredLocation: {
    cityOrTown: 'Nalasopara West',
    district: 'Palghar',
    state: 'Maharashtra',
    country: 'India',
    countryCode: 'IN',
    pinCode: '401203',
    displayLine: 'Nalasopara West, Palghar, Maharashtra, India — PIN 401203',
  },
  officialEmail: 'northmananalytics@gmail.com',
  nicCodes: [
    {
      code: '63121',
      description:
        'Operation of web sites that use a search engine to generate and maintain extensive databases of Internet addresses and content in an easily searchable format.',
    },
    {
      code: '63122',
      description:
        'Operation of other websites that act as portals to the Internet, such as media sites providing periodically updated content.',
    },
  ] as UdyamNicCode[],
  regulatoryBoundaryNote:
    'NorthMan Analytics is registered as a Micro Enterprise under India’s Ministry of Micro, Small and Medium Enterprises (Udyam). Udyam registration is an MSME enterprise classification and does NOT constitute SEBI Investment Adviser, Research Analyst, Broker-Dealer, or Asset Management authorization. All analytics, market news, financial lessons, and the isolated US Paper Trading simulator are strictly informational and educational.',
} as const;
