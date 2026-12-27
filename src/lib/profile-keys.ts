export type ProfileFieldDefinition = {
  key: string;
  label: string;
  aliases: readonly string[];
  autocomplete?: readonly string[];
  inputType?: 'email' | 'tel' | 'url';
};

export const PROFILE_GROUPS = [
  {
    title: 'Contact',
    fields: [
      { key: 'firstName', label: 'First name', aliases: ['given name', 'forename', 'legal first name'], autocomplete: ['given-name'] },
      { key: 'middleName', label: 'Middle name', aliases: ['legal middle name'], autocomplete: ['additional-name'] },
      { key: 'lastName', label: 'Last name', aliases: ['surname', 'family name', 'legal last name'], autocomplete: ['family-name'] },
      { key: 'preferredName', label: 'Preferred name', aliases: ['preferred first name', 'chosen name'] },
      { key: 'fullName', label: 'Full name', aliases: ['name', 'legal name', 'full legal name', 'applicant name', 'your name'], autocomplete: ['name'] },
      { key: 'email', label: 'Email', aliases: ['email address', 'e-mail', 'e-mail address', 'personal email', 'personal email address', 'your email'], autocomplete: ['email'], inputType: 'email' },
      { key: 'phone', label: 'Phone number', aliases: ['phone', 'telephone', 'telephone number', 'mobile', 'mobile number', 'mobile phone', 'mobile phone number', 'cell phone', 'contact number'], autocomplete: ['tel'], inputType: 'tel' },
    ],
  },
  {
    title: 'Address',
    fields: [
      { key: 'addressLine1', label: 'Address line 1', aliases: ['street address', 'address', 'street', 'address 1'], autocomplete: ['address-line1', 'street-address'] },
      { key: 'addressLine2', label: 'Address line 2', aliases: ['apartment', 'apt suite unit', 'address 2'], autocomplete: ['address-line2'] },
      { key: 'city', label: 'City', aliases: ['town', 'city town', 'current city'], autocomplete: ['address-level2'] },
      { key: 'region', label: 'State or province', aliases: ['state', 'province', 'region', 'state province', 'state province region'], autocomplete: ['address-level1'] },
      { key: 'postalCode', label: 'Postal code', aliases: ['zip', 'zip code', 'zip postal code', 'postcode', 'pin code'], autocomplete: ['postal-code'] },
      { key: 'country', label: 'Country', aliases: ['country of residence', 'current country', 'country region'], autocomplete: ['country', 'country-name'] },
    ],
  },
  {
    title: 'Links',
    fields: [
      { key: 'linkedIn', label: 'LinkedIn URL', aliases: ['linkedin', 'linkedin profile', 'linkedin profile url', 'linkedin link'], inputType: 'url' },
      { key: 'github', label: 'GitHub URL', aliases: ['github', 'github profile', 'github profile url', 'github link'], inputType: 'url' },
      { key: 'portfolio', label: 'Portfolio URL', aliases: ['portfolio', 'online portfolio', 'portfolio website', 'portfolio link'], inputType: 'url' },
      { key: 'website', label: 'Personal website', aliases: ['website', 'website url', 'personal website url', 'personal url'], autocomplete: ['url'], inputType: 'url' },
    ],
  },
  {
    title: 'Education',
    fields: [
      { key: 'school', label: 'School or university', aliases: ['school', 'university', 'college', 'institution', 'school name', 'university name', 'educational institution'] },
      { key: 'degree', label: 'Degree', aliases: ['degree type', 'degree earned', 'highest degree', 'qualification', 'degree level'] },
      { key: 'major', label: 'Field of study', aliases: ['major', 'discipline', 'specialization', 'area of study'] },
      { key: 'graduationYear', label: 'Graduation year', aliases: ['year of graduation', 'expected graduation year', 'year graduated'] },
    ],
  },
  {
    title: 'Experience',
    fields: [
      { key: 'currentTitle', label: 'Current job title', aliases: ['current title', 'current position', 'current role'], autocomplete: ['organization-title'] },
      { key: 'currentEmployer', label: 'Current employer', aliases: ['current company', 'current organization', 'current company name'], autocomplete: ['organization'] },
    ],
  },
] as const satisfies readonly { title: string; fields: readonly ProfileFieldDefinition[] }[];

export type ProfileKey = (typeof PROFILE_GROUPS)[number]['fields'][number]['key'];

export const PROFILE_FIELDS: readonly ProfileFieldDefinition[] =
  PROFILE_GROUPS.flatMap(({ fields }): readonly ProfileFieldDefinition[] => fields);
