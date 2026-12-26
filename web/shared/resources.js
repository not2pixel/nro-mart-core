// Describes every table the admin panel can edit.
// Shared: the server uses it to validate data, the UI uses it to draw tables and forms.
export const COURSES = ['Spanish', 'French', 'English', 'Japanese', 'German', 'Korean', 'Italian', 'Chinese', 'Portuguese', 'Other'];
export const LEAGUES = ['Bronze', 'Silver', 'Gold', 'Sapphire', 'Ruby', 'Emerald', 'Amethyst', 'Pearl', 'Obsidian', 'Diamond'];
const same = (list) => list.map((x) => [x, x]);

const name = { key: 'name', label: 'Name', type: 'text', required: true, list: true };
const slug = { key: 'slug', label: 'URL slug', type: 'slug', from: 'name', hint: 'Leave empty to create it from the name' };
const thumb = { key: 'thumbnail', label: 'Image', type: 'image', list: true, hint: 'Optional. Without one, an icon is shown' };
const desc = { key: 'description', label: 'Description', type: 'textarea' };
const active = { key: 'active', label: 'Visible', type: 'bool', default: true, list: true };
const price = { key: 'price', label: 'Price (₫)', type: 'int', min: 1, required: true, list: true };
const login = [
  { key: 'account_name', label: 'Login', type: 'text', required: true, list: true },
  { key: 'password', label: 'Password', type: 'text', required: true },
];
const sale = [
  { key: 'status', label: 'Status', type: 'readonly', list: true },
  { key: 'buyer', label: 'Buyer', type: 'readonly', list: true },
];

export const RESOURCES = {
  services: {
    table: 'services', title: 'Services', search: 'name',
    fields: [name, slug,
      { key: 'icon', label: 'Font Awesome icon', type: 'text', required: true, default: 'fa-bolt', pattern: '^fa-[a-z0-9-]+$' },
      { key: 'color', label: 'Color', type: 'select', options: ['green', 'blue', 'yellow', 'orange', 'red', 'purple'].map((c) => [c, c[0].toUpperCase() + c.slice(1)]), required: true, default: 'green', list: true },
      { key: 'requires_password', label: 'Ask for the Duolingo password', type: 'bool', default: true, list: true }, thumb, desc, active],
  },
  packages: {
    table: 'service_packages', title: 'Packages', search: 'name',
    fields: [{ key: 'service_id', label: 'Service', type: 'ref', ref: 'services', required: true, list: true }, name, price,
      { key: 'estimated_time', label: 'Delivery time (minutes)', type: 'int', min: 1 }, desc, active],
  },
  'account-categories': { table: 'account_categories', title: 'Account categories', search: 'name', fields: [name, slug, thumb, desc, active] },
  accounts: {
    table: 'duo_accounts', title: 'Accounts', search: 'account_name', sellable: true,
    fields: [
      { key: 'category_id', label: 'Category', type: 'ref', ref: 'account-categories', required: true, list: true },
      ...login, price,
      { key: 'course', label: 'Course', type: 'select', options: same(COURSES), required: true, list: true },
      { key: 'league', label: 'League', type: 'select', options: same(LEAGUES), required: true, default: 'Bronze' },
      { key: 'streak', label: 'Streak (days)', type: 'int', min: 0, default: 0, list: true },
      { key: 'total_xp', label: 'Total XP', type: 'int', min: 0, default: 0, list: true },
      { key: 'gems', label: 'Gems', type: 'int', min: 0, default: 0 },
      { key: 'has_super', label: 'Has Super Duolingo', type: 'bool' },
      { key: 'note', label: 'Highlights (public)', type: 'textarea' },
      { key: 'thumb', label: 'Cover image', type: 'image' },
      { key: 'images', label: 'Screenshots', type: 'images' },
      ...sale,
    ],
  },
  'random-categories': { table: 'random_categories', title: 'Mystery boxes', search: 'name', fields: [name, slug, thumb, desc, active] },
  'random-accounts': {
    table: 'random_accounts', title: 'Mystery accounts', search: 'account_name', sellable: true, bulk: true,
    fields: [
      { key: 'category_id', label: 'Mystery box', type: 'ref', ref: 'random-categories', required: true, list: true },
      ...login, price,
      { key: 'note', label: 'Public note', type: 'textarea' },
      { key: 'note_buyer', label: 'Note for the buyer', type: 'textarea' },
      thumb, ...sale,
    ],
  },
  wheels: {
    table: 'lucky_wheels', title: 'Prize wheels', search: 'name',
    fields: [name, slug, desc,
      { key: 'rules', label: 'Rules', type: 'textarea' },
      { key: 'price_per_spin', label: 'Price per spin (₫)', type: 'int', min: 1, required: true, list: true },
      { key: 'config', label: 'Prizes (8 segments, clockwise)', type: 'wheel', required: true }, active],
  },
  'discount-codes': {
    table: 'discount_codes', title: 'Discount codes', search: 'code',
    fields: [
      { key: 'code', label: 'Code', type: 'code', required: true, list: true },
      { key: 'discount_type', label: 'Discount type', type: 'select', options: [['percentage', 'Percentage'], ['fixed_amount', 'Fixed amount']], required: true, list: true },
      { key: 'discount_value', label: 'Value (% or ₫)', type: 'int', min: 1, required: true, list: true },
      { key: 'max_discount_value', label: 'Maximum discount (₫)', type: 'int', min: 1 },
      { key: 'min_purchase_amount', label: 'Minimum order (₫)', type: 'int', min: 0, default: 0 },
      { key: 'usage_limit', label: 'Total uses', type: 'int', min: 1, hint: 'Leave empty for no limit' },
      { key: 'per_user_limit', label: 'Uses per customer', type: 'int', min: 1, hint: 'Leave empty for no limit' },
      { key: 'applicable_to', label: 'Applies to', type: 'select', options: [['service', 'Services'], ['account', 'Accounts'], ['random_account', 'Mystery accounts']], hint: 'Leave empty for everything' },
      { key: 'item_ids', label: 'Only for these IDs', type: 'ids', hint: 'Separate with commas. For services, use package IDs' },
      { key: 'expire_date', label: 'Expires', type: 'date' }, desc,
      { key: 'usage_count', label: 'Used', type: 'readonly', list: true },
      { ...active, key: 'is_active' },
    ],
  },
  'bank-accounts': {
    table: 'bank_accounts', title: 'Bank accounts', search: 'bank_name',
    fields: [
      { key: 'bank_name', label: 'Bank', type: 'text', required: true, list: true, hint: 'For example MBBank, Vietcombank' },
      { key: 'account_name', label: 'Account holder', type: 'text', required: true, list: true },
      { key: 'account_number', label: 'Account number', type: 'text', required: true, list: true },
      { key: 'branch', label: 'Branch', type: 'text' }, { key: 'note', label: 'Note', type: 'textarea' },
      { key: 'prefix', label: 'Transfer note prefix', type: 'text', required: true, default: 'duoshop', pattern: '^[A-Za-z]{3,20}$', hint: 'Letters only, 3 to 20 characters' },
      { key: 'auto_confirm', label: 'Credit automatically', type: 'bool', list: true },
      { key: 'access_token', label: 'SePay API token (only for the cron job)', type: 'secret' },
      { ...active, key: 'is_active' },
    ],
  },
  notifications: {
    table: 'notifications', title: 'Welcome messages', search: 'content',
    fields: [{ key: 'class_favicon', label: 'Font Awesome icon', type: 'text', required: true, default: 'fa-bell', pattern: '^fa-[a-z0-9-]+$', list: true },
      { key: 'content', label: 'Text', type: 'textarea', required: true, list: true }],
  },
};

export const SETTINGS = [
  { id: 'general', title: 'General', fields: [
    { key: 'site_name', label: 'Shop name', type: 'text' }, { key: 'site_description', label: 'Description', type: 'textarea' },
    { key: 'site_logo', label: 'Logo', type: 'image', hint: 'Leave empty to use the built-in DuoShop logo' },
    { key: 'home_notification', label: 'Home page notice', type: 'textarea' }, { key: 'welcome_modal', label: 'Show the welcome popup', type: 'bool' }] },
  { id: 'contact', title: 'Contact', fields: [
    ['phone', 'Hotline'], ['email', 'Email'], ['zalo', 'Zalo number'], ['address', 'Address'], ['working_hours', 'Working hours'],
  ].map(([key, label]) => ({ key, label, type: 'text' })).concat(
    ['facebook', 'youtube', 'telegram', 'discord', 'tiktok'].map((key) => ({ key, label: `${key[0].toUpperCase()}${key.slice(1)} link`, type: 'url' }))) },
  { id: 'card', title: 'Phone card top-up', fields: [
    { key: 'payment.card.active', label: 'Accept phone cards', type: 'bool' },
    { key: 'payment.card.partner_website', label: 'Partner', type: 'select', options: same(['thesieure.com', 'cardvip.vn', 'doithe1s.vn']) },
    { key: 'payment.card.partner_id', label: 'Partner ID', type: 'text' }, { key: 'payment.card.partner_key', label: 'Partner key', type: 'secret' },
    { key: 'payment.card.discount_percent', label: 'Card fee (%)', type: 'int', min: 0, max: 99 }] },
  { id: 'bank', title: 'Bank transfer', fields: [
    { key: 'payment.bank.active', label: 'Accept bank transfers', type: 'bool' },
    { key: 'payment.bank.webhook_key', label: 'SePay webhook key', type: 'secret', hint: 'Set the same key in SePay, using API Key authentication' }] },
];

export const slugify = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/gi, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
