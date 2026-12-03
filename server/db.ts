import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isSupabaseConfigured } from './supabase';
import type {
  ArchVariant,
  Category,
  DiscountCoupon,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  Review,
  ShippingZone,
  SiteSettings,
} from '../src/shared/types';
import { computeStockStatus, ORDER_STATUS_META } from '../src/shared/rules';

const DB_PATH = process.env.MESK_DB_PATH || path.join(process.cwd(), 'data', 'mesk.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      custom_permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT,
      password_hash TEXT,
      addresses_json TEXT NOT NULL DEFAULT '[]',
      wishlist_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL,
      subject_type TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      subject_type TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      cover_image TEXT NOT NULL DEFAULT '',
      arch_style TEXT NOT NULL DEFAULT 'horseshoe',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      sku TEXT NOT NULL UNIQUE,
      category_id TEXT NOT NULL REFERENCES categories(id),
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      discount_price REAL,
      available_qty INTEGER NOT NULL DEFAULT 0,
      reserved_qty INTEGER NOT NULL DEFAULT 0,
      sold_qty INTEGER NOT NULL DEFAULT 0,
      incoming_qty INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      colors_json TEXT NOT NULL DEFAULT '[]',
      sizes_json TEXT NOT NULL DEFAULT '[]',
      materials_json TEXT NOT NULL DEFAULT '[]',
      specifications_json TEXT NOT NULL DEFAULT '{}',
      shipping_notes TEXT NOT NULL DEFAULT '',
      arch_style TEXT NOT NULL DEFAULT 'horseshoe',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_bundle INTEGER NOT NULL DEFAULT 0,
      bundle_items_json TEXT NOT NULL DEFAULT '[]',
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      primary_image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku_suffix TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '',
      color_hex TEXT NOT NULL DEFAULT '#581526',
      size TEXT NOT NULL DEFAULT '',
      material TEXT NOT NULL DEFAULT '',
      price_override REAL,
      stock_qty INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_primary INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS shipping_zones (
      id TEXT PRIMARY KEY,
      governorate TEXT NOT NULL UNIQUE,
      city_or_zone TEXT NOT NULL DEFAULT '',
      fee REAL NOT NULL,
      estimate_min_days INTEGER NOT NULL DEFAULT 2,
      estimate_max_days INTEGER NOT NULL DEFAULT 5,
      estimate_text TEXT NOT NULL,
      is_remote INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      delivery_instructions TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      idempotency_key TEXT UNIQUE,
      customer_id TEXT REFERENCES customers(id),
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      alt_phone TEXT NOT NULL DEFAULT '',
      governorate TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      building_number TEXT NOT NULL DEFAULT '',
      floor_apartment TEXT NOT NULL DEFAULT '',
      delivery_instructions TEXT NOT NULL DEFAULT '',
      customer_notes TEXT NOT NULL DEFAULT '',
      internal_admin_notes TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      coupon_code TEXT,
      shipping_fee REAL NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      expected_delivery_text TEXT NOT NULL,
      reservation_expires_at TEXT,
      allow_unpaid_shipment INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      product_sku TEXT NOT NULL,
      product_image TEXT NOT NULL,
      selected_color TEXT NOT NULL DEFAULT '',
      selected_size TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      original_unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      status_label_ar TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'Messenger',
      confirmed_by_admin_id TEXT,
      confirmed_by_admin_name TEXT,
      confirmed_at TEXT,
      verification_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      delta INTEGER NOT NULL,
      type TEXT NOT NULL,
      reason TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      customer_display_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS banners (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      cta_primary_text TEXT NOT NULL,
      cta_primary_link TEXT NOT NULL,
      cta_secondary_text TEXT NOT NULL DEFAULT '',
      cta_secondary_link TEXT NOT NULL DEFAULT '',
      desktop_image TEXT NOT NULL,
      mobile_image TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      starts_at TEXT,
      ends_at TEXT
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      customer_id TEXT,
      order_number TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      value REAL NOT NULL,
      min_order_amount REAL NOT NULL DEFAULT 0,
      category_id TEXT,
      product_id TEXT,
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
  `);
}

const IMG = {
  hero: '/src/assets/images/hero_andalusian_courtyard_1796306904636.jpg',
  winterShawl: '/src/assets/images/product_winter_shawl_1796306905491.jpg',
  prayerGarment: '/src/assets/images/product_prayer_garment_1796306904175.jpg',
  perfume: '/src/assets/images/product_oud_perfume_1796306904571.jpg',
  handkerchief: '/src/assets/images/product_embroidered_handkerchief_1796306905421.jpg',
  cottonShawl: '/src/assets/images/product_cotton_shawl_set_1796306905088.jpg',
};

const DEFAULT_SETTINGS: SiteSettings = {
  storeName: 'MESK | مِسك',
  storeSubtitle: 'تفاصيل مختارة... لترافق يومكِ',
  logoUrl: '/brand/mesk-header-dark.svg',
  currency: 'EGP',
  language: 'ar',
  timezone: 'Africa/Cairo',
  announcementEnabled: true,
  facebookUrl: '',
  messengerUrl: '',
  instagramUrl: '',
  tiktokUrl: '',
  pinterestUrl: '',
  storyTitle: 'حكاية مِسك',
  storyBody: [
    'مِسك ليست مجرد منتجات، بل مساحة تجمع الذوق والاهتمام بالتفاصيل.',
    'نختار كل قطعة بعناية، ونهتم بجمال التصميم وجودة الاختيار، لنقدم لكِ منتجات تضيف لمسة من الأناقة إلى تفاصيل يومكِ.',
    'من الشالات والإسدالات إلى العطور والهدايا، نؤمن أن لكل تفصيلة حكاية تستحق أن تُروى.',
    'أهلًا بكِ في عالم مِسك.',
  ].join('\n\n'),
  storyImage: IMG.hero,
  orderPrefix: 'MESK',
  reservationExpiryHours: 48,
  defaultLowStockThreshold: 5,
  defaultRemoteEstimate: 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.',
  seoTitle: 'MESK | مِسك — تفاصيل مختارة ترافق يومكِ',
  seoDescription:
    'متجر مِسك للذوق الرفيع: شالات، إسدالات صلاة، عطور، زيوت عطرية خام، مناديل كتب كتاب مطرزة يدويًا وهدايا مختارة.',
  socialShareImage: IMG.hero,
  shippingPolicyText:
    'يتم شحن جميع طلبات مِسك من القاهرة بعناية فائقة داخل تغليف يحفظ جودة القطع.\n\nمدة التوصيل المتوقعة من 2 إلى 3 أيام داخل القاهرة والجيزة، ومن يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.\n\nتُحسب تكلفة الشحن تلقائيًا عند اختيار المحافظة قبل تأكيد الطلب.',
  privacyPolicyText:
    'تحترم مِسك خصوصية بياناتكِ وتلتزم بعدم مشاركة أرقام الهواتف أو العناوين مع أي طرف ثالث إلا لغرض تسليم الطلب عبر شركة الشحن المعتمدة.\n\nتخضع بيانات الطلبات للمراجعة الآمنة ولا تُعرض لأي عميل آخر.',
  termsText:
    'بتأكيد الطلب عبر منصة مِسك، يتم حجز القطع المختارة مؤقتًا لمدة 48 ساعة لحين استكمال التواصل وترتيب الدفع عبر ماسنجر الرسمي.\n\nلا يُعتبر الطلب مدفوعًا إلا بعد تأكيد استلام المبلغ يدويًا من إدارة مِسك.',
  faqItems: [
    {
      q: 'كيف يتم الدفع وتأكيد الطلب؟',
      a: 'بعد تسجيل طلبكِ عبر الموقع، يظهر لكِ رقم الطلب وزر الانتقال إلى ماسنجر الرسمي لمِسك لإتمام وسيلة الدفع المناسبة، ثم يقوم فريقنا بتأكيد استلام الدفع وتحديث حالة طلبكِ فورًا.',
    },
    {
      q: 'كم تستغرق مدة التوصيل؟',
      a: 'القاهرة والجيزة خلال 2 إلى 3 أيام عمل، والمحافظات والوجه القبلي والبحري من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.',
    },
    {
      q: 'هل يمكن تخصيص تطريز مناديل كتب الكتاب؟',
      a: 'نعم، يمكنكِ كتابة الأسماء والتاريخ وملاحظات التطريز في خانة ملاحظات الطلب، وسيتم مراجعتها معكِ عبر ماسنجر.',
    },
  ],
};

function seedInitialData() {
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount > 0) return;

  const now = new Date().toISOString();

  const categoriesSeed: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    coverImage: string;
    archStyle: ArchVariant;
    order: number;
  }> = [
    { id: 'cat-winter-shawls', name: 'شالات شتوي', slug: 'winter-shawls', description: 'شالات صوف وكشمير دافئة بنقوش وتطريز راقٍ.', coverImage: IMG.winterShawl, archStyle: 'horseshoe', order: 1 },
    { id: 'cat-cotton-shawls', name: 'شالات قطن', slug: 'cotton-shawls', description: 'خامات قطن ومودال ناعمة للاستخدام اليومي المريح.', coverImage: IMG.cottonShawl, archStyle: 'lobed', order: 2 },
    { id: 'cat-body-care', name: 'منتجات عناية بالجسم والبشرة', slug: 'body-skincare', description: 'تركيبات طبيعية لطيفة لروتين عناية هادئ.', coverImage: IMG.perfume, archStyle: 'niche', order: 3 },
    { id: 'cat-perfumes', name: 'عطور', slug: 'perfumes', description: 'عطور مركبة بنفحات المسك والعنبر والورد الدمشقي.', coverImage: IMG.perfume, archStyle: 'horseshoe', order: 4 },
    { id: 'cat-essential-oils', name: 'زيوت عطرية خام', slug: 'raw-essential-oils', description: 'زيوت عطرية مركزة نقية تدوم طوال اليوم.', coverImage: IMG.perfume, archStyle: 'ogee', order: 5 },
    { id: 'cat-scarves', name: 'كوفيات', slug: 'scarves', description: 'كوفيات ناعمة بألوان أندلسية دافئة.', coverImage: IMG.winterShawl, archStyle: 'lobed', order: 6 },
    { id: 'cat-wedding-handkerchiefs', name: 'مناديل كتب كتاب بتطريز يدوي', slug: 'wedding-handkerchiefs', description: 'قطع تذكارية مطرزة يدويًا بخيوط الحرير والقصب.', coverImage: IMG.handkerchief, archStyle: 'lobed', order: 7 },
    { id: 'cat-dresses', name: 'فساتين', slug: 'dresses', description: 'فساتين محتشمة بقصات انسيابية وأقمشة فاخرة.', coverImage: IMG.prayerGarment, archStyle: 'horseshoe', order: 8 },
    { id: 'cat-prayer-isdal', name: 'إسدال صلاة', slug: 'prayer-isdal', description: 'إسدالات قطنية مريحة بتفاصيل دانتيل وتطريز ناعم.', coverImage: IMG.prayerGarment, archStyle: 'horseshoe', order: 9 },
    { id: 'cat-pocket-isdal', name: 'إسدال جيب', slug: 'pocket-isdal', description: 'إسدال عملي خفيف مناسب للحقيبة والسفر.', coverImage: IMG.prayerGarment, archStyle: 'ogee', order: 10 },
    { id: 'cat-prayer-mats', name: 'مصليات', slug: 'prayer-mats', description: 'مصليات مبطنة بتصميمات تراثية مريحة.', coverImage: IMG.winterShawl, archStyle: 'niche', order: 11 },
    { id: 'cat-jebona', name: 'جيبونة', slug: 'jebona', description: 'جيبونات قطنية ناعمة تحت الفساتين والإسدالات.', coverImage: IMG.cottonShawl, archStyle: 'ogee', order: 12 },
    { id: 'cat-skirts', name: 'جيب (تنورة)', slug: 'skirts', description: 'تنانير بقصات واسعة ومحتشمة تناسب كل الأوقات.', coverImage: IMG.prayerGarment, archStyle: 'horseshoe', order: 13 },
    { id: 'cat-watches', name: 'ساعات أصلية', slug: 'original-watches', description: 'ساعات مختارة أصلية بتفاصيل كلاسيكية أنيقة.', coverImage: IMG.perfume, archStyle: 'niche', order: 14 },
    { id: 'cat-misc', name: 'منتجات متنوعة', slug: 'miscellaneous', description: 'إكسسوارات وهدايا مختارة بعناية.', coverImage: IMG.handkerchief, archStyle: 'lobed', order: 15 },
    { id: 'cat-offers', name: 'عروض خاصة', slug: 'special-offers', description: 'باقات وهدايا مِسك بأسعار مميزة.', coverImage: IMG.cottonShawl, archStyle: 'niche', order: 16 },
  ];

  const insertCat = db.prepare(`
    INSERT INTO categories (id, name, slug, description, cover_image, arch_style, display_order, is_active, seo_title, seo_description)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  for (const c of categoriesSeed) {
    insertCat.run(
      c.id,
      c.name,
      c.slug,
      c.description,
      c.coverImage,
      c.archStyle,
      c.order,
      `${c.name} | مِسك`,
      c.description
    );
  }

  const productsSeed = [
    {
      id: 'prod-kashmir-burgundy',
      name: 'شال كشمير أندلسي — عنابي وعاجي',
      slug: 'andalusian-cashmere-shawl-burgundy',
      sku: 'MSK-SHW-101',
      categoryId: 'cat-winter-shawls',
      description: 'شال شتوي فاخر من مزيج الكشمير والصوف الناعم بلون مِسك العنابي الأيقوني مع وجه عاجي دافئ وحواف مهدبة بعناية.',
      price: 780,
      discountPrice: 690,
      qty: 24,
      colors: ['عنابي / عاجي', 'رملي دافئ', 'توتي داكن'],
      sizes: ['200 × 70 سم'],
      materials: ['كشمير ناعم مع صوف طبيعي'],
      specs: { 'نوع القماش': 'مزيج كشمير وصوف', 'الأبعاد': '200 × 70 سم', 'الموسم': 'شتوي', 'العناية': 'غسيل يدوي بماء بارد' },
      archStyle: 'horseshoe',
      featured: 1,
      isNew: 1,
      image: IMG.winterShawl,
    },
    {
      id: 'prod-isdal-sakina',
      name: 'إسدال صلاة سكينة — عاجي ووردي ترابي',
      slug: 'sakina-prayer-isdal-ivory-rose',
      sku: 'MSK-ISD-201',
      categoryId: 'cat-prayer-isdal',
      description: 'إسدال صلاة فضفاض من القطن المصري الفاخر بتفاصيل مطرزة عند الصدر والأكمام مع طرحة متصلة واسعة.',
      price: 920,
      discountPrice: null,
      qty: 18,
      colors: ['عاجي ووردي ترابي', 'عاجي صافي', 'أخضر زيتي هادئ'],
      sizes: ['مقاس موحد (فري سايز)', 'طول خاص 155 سم'],
      materials: ['قطن مصري 100% عالي التهوية'],
      specs: { 'الخامة': 'قطن مصري ناعم', 'التصميم': 'قطعة واحدة مع طرحة متصلة', 'الطول': '150 - 155 سم' },
      archStyle: 'horseshoe',
      featured: 1,
      isNew: 1,
      image: IMG.prayerGarment,
    },
    {
      id: 'prod-perfume-gharnata',
      name: 'عطر غرناطة — مسك وعود دمشقي',
      slug: 'granada-musk-oud-perfume',
      sku: 'MSK-PRF-301',
      categoryId: 'cat-perfumes',
      description: 'توليفة عطرية هادئة تفتتح ببتلات الورد الدمشقي وتستقر على المسك الأبيض وخشب العود المعتق والعنبر.',
      price: 1150,
      discountPrice: 980,
      qty: 14,
      colors: ['زجاجة كريستال بغطاء نحاسي'],
      sizes: ['50 مل', '100 مل'],
      materials: ['زيوت عطرية فرنسية وشرقية مركزة'],
      specs: { 'الحجم': '50 مل / 100 مل', 'العائلة العطرية': 'شرقي زهري بالمسك', 'التركيز': 'Eau de Parfum' },
      archStyle: 'horseshoe',
      featured: 1,
      isNew: 0,
      image: IMG.perfume,
    },
    {
      id: 'prod-handkerchief-katb-kitab',
      name: 'منديل كتب كتاب بتطريز يدوي — إكليل الورد',
      slug: 'embroidered-katb-kitab-handkerchief',
      sku: 'MSK-HND-401',
      categoryId: 'cat-wedding-handkerchiefs',
      description: 'منديل كتان طبيعي عاجي بحواف دانتيل قطنية وتطريز يدوي كامل لورود العنابي وأوراق الذهب العتيق مع إمكانية كتابة الأسماء والتاريخ.',
      price: 650,
      discountPrice: null,
      qty: 12,
      colors: ['عاجي / تطريز عنابي وذهبي', 'عاجي / تطريز أزرق أندلسي'],
      sizes: ['35 × 35 سم'],
      materials: ['كتان طبيعي 100% ودانتيل قطني'],
      specs: { 'التطريز': 'يدوي بالكامل', 'التخصيص': 'إمكانية إضافة الأسماء والتاريخ', 'مدة التجهيز': '3 إلى 5 أيام عمل' },
      archStyle: 'lobed',
      featured: 1,
      isNew: 1,
      image: IMG.handkerchief,
    },
    {
      id: 'prod-cotton-shawl-collection',
      name: 'مجموعة شالات مودال قطن يومية',
      slug: 'daily-modal-cotton-shawl-set',
      sku: 'MSK-CTN-501',
      categoryId: 'cat-cotton-shawls',
      description: 'شالات قطن مودال ناعمة خفيفة الوزن لا تنزلق، متوفرة بدرجات مِسك المستوحاة من القصور الأندلسية.',
      price: 340,
      discountPrice: 295,
      qty: 35,
      colors: ['عاجي كريمي', 'وردي ترابي', 'تيراكوتا', 'تركواز داكن'],
      sizes: ['190 × 75 سم'],
      materials: ['مودال قطن تركي ناعم'],
      specs: { 'نوع القماش': 'مودال قطن', 'الأبعاد': '190 × 75 سم', 'الموسم': 'جميع الفصول' },
      archStyle: 'lobed',
      featured: 1,
      isNew: 1,
      image: IMG.cottonShawl,
    },
    {
      id: 'prod-raw-oil-amber',
      name: 'زيت عطري خام — مسك الختام والعنبر',
      slug: 'raw-essential-oil-amber-musk',
      sku: 'MSK-OIL-601',
      categoryId: 'cat-essential-oils',
      description: 'زيت عطري خام نقي خالٍ من الكحول بنفحات المسك الأبيض والعنبر الدافئ، مثالي للتعطير اليومي المباشر.',
      price: 420,
      discountPrice: null,
      qty: 20,
      colors: ['قطارة زجاجية ذهبية'],
      sizes: ['12 مل', '24 مل'],
      materials: ['زيت عطري نقي خالٍ من الكحول'],
      specs: { 'الحجم': '12 مل / 24 مل', 'العائلة العطرية': 'مسك وعنبر نقي', 'الخلو من الكحول': 'نعم 100%' },
      archStyle: 'ogee',
      featured: 1,
      isNew: 0,
      image: IMG.perfume,
    },
    {
      id: 'prod-pocket-isdal-travel',
      name: 'إسدال جيب عملي للحقيبة — قماش سي واي',
      slug: 'travel-pocket-isdal-compact',
      sku: 'MSK-PKT-701',
      categoryId: 'cat-pocket-isdal',
      description: 'إسدال صلاة خفيف يُطوى داخل جيب مدمج أنيق بحجم راحة اليد، مثالي للعمل والجامعة والسفر.',
      price: 490,
      discountPrice: 430,
      qty: 22,
      colors: ['بيج رملي', 'أزرق أندلسي', 'عنابي'],
      sizes: ['مقاس موحد'],
      materials: ['كريب ناعم بارد غير شفاف'],
      specs: { 'الوزن': 'خفيف جدًا', 'الملحقات': 'حقيبة جيب مدمجة', 'العناية': 'لا يحتاج كي' },
      archStyle: 'ogee',
      featured: 0,
      isNew: 1,
      image: IMG.prayerGarment,
    },
    {
      id: 'prod-gift-bundle-andalus',
      name: 'باقة هدية مِسك الأندلسية (شال + عطر + منديل)',
      slug: 'mesk-andalusian-gift-bundle',
      sku: 'MSK-BND-901',
      categoryId: 'cat-offers',
      description: 'صندوق هدايا فاخر يجمع شال كشمير عنابي مع عطر غرناطة 50 مل ومنديل كتان أنيق بتغليف مِسك الخاص.',
      price: 1950,
      discountPrice: 1650,
      qty: 8,
      colors: ['تغليف صندوق مِسك العنابي'],
      sizes: ['مجموعة متكاملة (3 قطع)'],
      materials: ['كشمير + عطر + كتان طبيعي'],
      specs: { 'محتويات الباقة': 'شال كشمير + عطر 50 مل + منديل', 'التغليف': 'صندوق هدايا فاخر بشريط حريري' },
      archStyle: 'niche',
      featured: 1,
      isNew: 0,
      image: IMG.winterShawl,
      isBundle: 1,
      bundleItems: [
        { productId: 'prod-kashmir-burgundy', productName: 'شال كشمير أندلسي', qty: 1 },
        { productId: 'prod-perfume-gharnata', productName: 'عطر غرناطة', qty: 1 },
        { productId: 'prod-handkerchief-katb-kitab', productName: 'منديل كتب كتاب', qty: 1 },
      ],
    },
    {
      id: 'prod-dress-qurtuba',
      name: 'فستان قرطبة الكتاني المحتشم',
      slug: 'cordoba-linen-modest-dress',
      sku: 'MSK-DRS-801',
      categoryId: 'cat-dresses',
      description: 'فستان طويل من الكتان المخلوط بالقطن بقصة انسيابية وأكمام مزمومة مريحة لإطلالة نهارية راقية.',
      price: 1380,
      discountPrice: null,
      qty: 10,
      colors: ['عاجي رملي', 'وردي ترابي'],
      sizes: ['S', 'M', 'L', 'XL'],
      materials: ['كتان وقطن طبيعي'],
      specs: { 'الخامة': 'كتان وقطن مبطن', 'المقاسات': 'S - M - L - XL', 'الطول': '145 سم' },
      archStyle: 'horseshoe',
      featured: 1,
      isNew: 1,
      image: IMG.prayerGarment,
    },
    {
      id: 'prod-prayer-mat-aqusunqur',
      name: 'مصلاة آق سنقر المبطنة بالقطيفة الناعمة',
      slug: 'aqsunqur-padded-prayer-mat',
      sku: 'MSK-MAT-802',
      categoryId: 'cat-prayer-mats',
      description: 'مصلاة طبية مبطنة بطبقة إسفنج عالية الكثافة وزخارف هندسية هادئة مستوحاة من السيراميك الأزرق والعنابي.',
      price: 560,
      discountPrice: 495,
      qty: 15,
      colors: ['أزرق أندلسي وعاجي', 'عنابي ورملي'],
      sizes: ['115 × 70 سم'],
      materials: ['قطيفة تركية مبطنة'],
      specs: { 'السمك': 'بطانة مريحة للمفاصل', 'الأبعاد': '115 × 70 سم' },
      archStyle: 'niche',
      featured: 0,
      isNew: 0,
      image: IMG.winterShawl,
    },
    {
      id: 'prod-watch-alhambra',
      name: 'ساعة كلاسيكية أصلية بميناء صدف وذهبي عتيق',
      slug: 'classic-mother-of-pearl-watch',
      sku: 'MSK-WTC-803',
      categoryId: 'cat-watches',
      description: 'ساعة نسائية أصلية بسوار معدني مطلي بالذهب العتيق وميناء لؤلؤي هادئ مع ضمان الأصالة.',
      price: 2450,
      discountPrice: 2190,
      qty: 4,
      colors: ['ذهبي عتيق / ميناء عاجي'],
      sizes: ['قطر 28 مم'],
      materials: ['ستانلس ستيل مقاوم للصدأ وزجاج مقوى'],
      specs: { 'الماركة': 'أصلية مستوردة', 'الموديل': 'Classic Pearl 28mm', 'الحالة': 'جديدة بالعلبة الأصلية', 'مقاومة الماء': '3 ATM' },
      archStyle: 'niche',
      featured: 0,
      isNew: 1,
      image: IMG.perfume,
    },
    {
      id: 'prod-body-mist-rose',
      name: 'لوشن ومعطر جسم بالمسك الأبيض واللوز',
      slug: 'white-musk-almond-body-care',
      sku: 'MSK-BDY-804',
      categoryId: 'cat-body-care',
      description: 'تركيبة مرطبة سريعة الامتصاص تترك البشرة ناعمة ومعطرة بنفحات المسك واللوز الدافئ.',
      price: 380,
      discountPrice: null,
      qty: 19,
      colors: ['عبوة 200 مل'],
      sizes: ['200 مل'],
      materials: ['زبدة الشيا، زيت اللوز الحلو، خلاصة المسك'],
      specs: { 'الحجم': '200 مل', 'نوع البشرة': 'مناسب لجميع أنواع البشرة' },
      archStyle: 'niche',
      featured: 0,
      isNew: 0,
      image: IMG.perfume,
    },
  ];

  const insertProd = db.prepare(`
    INSERT INTO products (
      id, name, slug, sku, category_id, description, price, discount_price,
      available_qty, reserved_qty, sold_qty, incoming_qty, low_stock_threshold,
      colors_json, sizes_json, materials_json, specifications_json, shipping_notes,
      arch_style, is_featured, is_new_arrival, is_best_seller, is_active, is_bundle,
      bundle_items_json, seo_title, seo_description, primary_image, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 5, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertImg = db.prepare(`
    INSERT INTO product_images (id, product_id, url, alt_text, sort_order, is_primary)
    VALUES (?, ?, ?, ?, 0, 1)
  `);

  for (const p of productsSeed) {
    insertProd.run(
      p.id,
      p.name,
      p.slug,
      p.sku,
      p.categoryId,
      p.description,
      p.price,
      p.discountPrice,
      p.qty,
      JSON.stringify(p.colors),
      JSON.stringify(p.sizes),
      JSON.stringify(p.materials),
      JSON.stringify(p.specs),
      'الشحن من القاهرة خلال 2–7 أيام حسب المحافظة.',
      p.archStyle,
      p.featured,
      p.isNew,
      p.isBundle ? 1 : 0,
      JSON.stringify(p.bundleItems || []),
      `${p.name} | مِسك`,
      p.description,
      p.image,
      now,
      now
    );
    insertImg.run(`img-${p.id}`, p.id, p.image, p.name);
  }

  // Shipping Zones across Egypt
  const zones: Array<[string, string, number, number, number, string, number]> = [
    ['القاهرة', 'جميع مناطق القاهرة', 55, 2, 3, 'مدة التوصيل المتوقعة من 2 إلى 3 أيام عمل', 0],
    ['الجيزة', 'الجيزة والشيخ زايد وأكتوبر', 60, 2, 3, 'مدة التوصيل المتوقعة من 2 إلى 3 أيام عمل', 0],
    ['الإسكندرية', 'مدينة الإسكندرية وبرج العرب', 70, 2, 4, 'مدة التوصيل المتوقعة من 2 إلى 4 أيام عمل', 0],
    ['القليوبية', 'بنها وشبرا والعبور', 65, 2, 4, 'مدة التوصيل المتوقعة من 2 إلى 4 أيام عمل', 0],
    ['الشرقية', 'الزقازيق والعاشر من رمضان', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['الدقهلية', 'المنصورة وميت غمر', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['الغربية', 'طنطا والمحلة الكبرى', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['المنوفية', 'شبين الكوم والسادات', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['البحيرة', 'دمنهور وكفر الدوار', 80, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['كفر الشيخ', 'كفر الشيخ ودسوق', 80, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['دمياط', 'دمياط ودمياط الجديدة', 80, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['بورسعيد', 'مدينة بورسعيد', 80, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['الإسماعيلية', 'الإسماعيلية والتل الكبير', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['السويس', 'مدينة السويس', 75, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['الفيوم', 'مدينة الفيوم', 80, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['بني سويف', 'بني سويف وبني سويف الجديدة', 85, 3, 5, 'مدة التوصيل المتوقعة من 3 إلى 5 أيام عمل', 0],
    ['المنيا', 'مدينة المنيا وملوي', 90, 3, 6, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['أسيوط', 'مدينة أسيوط', 95, 3, 6, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['سوهاج', 'مدينة سوهاج وأخميم', 95, 3, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['قنا', 'مدينة قنا ونجع حمادي', 100, 3, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['الأقصر', 'مدينة الأقصر', 105, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['أسوان', 'مدينة أسوان', 110, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['البحر الأحمر', 'الغردقة وسفاجا', 115, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['مطروح', 'مرسى مطروح والعلمين', 115, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['الوادي الجديد', 'الخارجة والداخلة', 125, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['جنوب سيناء', 'شرم الشيخ والطور', 120, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
    ['شمال سيناء', 'العريش', 125, 4, 7, 'مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة.', 1],
  ];

  const insertZone = db.prepare(`
    INSERT INTO shipping_zones (id, governorate, city_or_zone, fee, estimate_min_days, estimate_max_days, estimate_text, is_remote, is_active, delivery_instructions)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  zones.forEach((z, idx) => {
    insertZone.run(
      `zone-${idx + 1}`,
      z[0],
      z[1],
      z[2],
      z[3],
      z[4],
      z[5],
      z[6],
      'يتم التواصل هاتفيًا قبل التسليم من قبل المندوب.'
    );
  });

  // Announcements
  db.prepare(`INSERT INTO announcements (id, text, priority, is_active) VALUES (?, ?, 1, 1)`).run(
    'ann-1',
    'تفاصيل مختارة... لترافق يومكِ'
  );
  db.prepare(`INSERT INTO announcements (id, text, priority, is_active) VALUES (?, ?, 2, 1)`).run(
    'ann-2',
    'توصيل لجميع محافظات مصر — مدة التوصيل المتوقعة من يومين إلى 7 أيام للمحافظات البعيدة عن القاهرة'
  );

  // Hero Banners
  db.prepare(`
    INSERT INTO banners (id, title, subtitle, cta_primary_text, cta_primary_link, cta_secondary_text, cta_secondary_link, desktop_image, mobile_image, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
  `).run(
    'banner-1',
    'تفاصيل صغيرة... تصنع سكينة يومكِ',
    'اختاري ما يشبهكِ من مِسك — شالات، إسدالات صلاة، عطور وهدايا مختارة مستوحاة من روح العمارة الأندلسية والتراث المصري.',
    'اكتشفي المجموعة',
    '/shop',
    'تسوقي الآن',
    '/category/winter-shawls',
    IMG.hero,
    IMG.hero
  );

  // Sample Promo Coupon
  db.prepare(`
    INSERT INTO discounts (id, code, type, value, min_order_amount, is_active, used_count)
    VALUES (?, ?, 'PERCENTAGE', 10, 400, 1, 0)
  `).run('disc-mesk10', 'MESK10', 10, 400);

  // Site Settings
  db.prepare(`INSERT INTO site_settings (key, value_json) VALUES (?, ?)`).run(
    'global',
    JSON.stringify(DEFAULT_SETTINGS)
  );
}

initSchema();
if (!isSupabaseConfigured()) {
  seedInitialData();
}

// Helper queries
export function getDefaultSiteSettings(): SiteSettings {
  return { ...DEFAULT_SETTINGS, faqItems: [...DEFAULT_SETTINGS.faqItems] };
}

export function getSiteSettings(): SiteSettings {
  const row = db.prepare(`SELECT value_json FROM site_settings WHERE key = 'global'`).get() as
    | { value_json: string }
    | undefined;
  if (!row) return DEFAULT_SETTINGS;
  const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
  delete parsed.returnPolicyText;
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export function saveSiteSettings(partial: Partial<SiteSettings>): SiteSettings {
  const merged = { ...getSiteSettings(), ...partial } as SiteSettings & Record<string, unknown>;
  delete merged.returnPolicyText;
  db.prepare(`
    INSERT INTO site_settings (key, value_json) VALUES ('global', ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
  `).run(JSON.stringify(merged));
  return merged;
}

export function mapCategoryRow(row: Record<string, unknown>): Category {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description ?? ''),
    coverImage: String(row.cover_image ?? ''),
    archStyle: (row.arch_style as ArchVariant) || 'horseshoe',
    displayOrder: Number(row.display_order ?? 0),
    isActive: Boolean(row.is_active),
    seoTitle: String(row.seo_title ?? ''),
    seoDescription: String(row.seo_description ?? ''),
    productCount: row.product_count !== undefined ? Number(row.product_count) : undefined,
  };
}

export function mapProductRow(row: Record<string, unknown>): Product {
  const availableQty = Number(row.available_qty ?? 0);
  const reservedQty = Number(row.reserved_qty ?? 0);
  const threshold = Number(row.low_stock_threshold ?? 5);
  const isActive = Boolean(row.is_active);
  const id = String(row.id);

  const images = db
    .prepare(`SELECT * FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC`)
    .all(id)
    .map((img) => ({
      id: String(img.id),
      productId: String(img.product_id),
      url: String(img.url),
      altText: String(img.alt_text ?? ''),
      sortOrder: Number(img.sort_order ?? 0),
      isPrimary: Boolean(img.is_primary),
    }));

  const variants = db
    .prepare(`SELECT * FROM product_variants WHERE product_id = ?`)
    .all(id)
    .map((v) => ({
      id: String(v.id),
      productId: String(v.product_id),
      skuSuffix: String(v.sku_suffix ?? ''),
      color: String(v.color ?? ''),
      colorHex: String(v.color_hex ?? '#581526'),
      size: String(v.size ?? ''),
      material: String(v.material ?? ''),
      priceOverride: v.price_override !== null ? Number(v.price_override) : null,
      stockQty: Number(v.stock_qty ?? 0),
    }));

  return {
    id,
    name: String(row.name),
    slug: String(row.slug),
    sku: String(row.sku),
    categoryId: String(row.category_id),
    categoryName: row.category_name ? String(row.category_name) : undefined,
    categorySlug: row.category_slug ? String(row.category_slug) : undefined,
    description: String(row.description ?? ''),
    price: Number(row.price),
    discountPrice: row.discount_price !== null ? Number(row.discount_price) : null,
    availableQty,
    reservedQty,
    soldQty: Number(row.sold_qty ?? 0),
    incomingQty: Number(row.incoming_qty ?? 0),
    lowStockThreshold: threshold,
    stockStatus: computeStockStatus(availableQty, reservedQty, threshold, isActive),
    colors: JSON.parse(String(row.colors_json || '[]')),
    sizes: JSON.parse(String(row.sizes_json || '[]')),
    materials: JSON.parse(String(row.materials_json || '[]')),
    specifications: JSON.parse(String(row.specifications_json || '{}')),
    shippingNotes: String(row.shipping_notes ?? ''),
    archStyle: (row.arch_style as ArchVariant) || 'horseshoe',
    isFeatured: Boolean(row.is_featured),
    isNewArrival: Boolean(row.is_new_arrival),
    isBestSeller: Boolean(row.is_best_seller),
    isActive,
    isBundle: Boolean(row.is_bundle),
    bundleItems: JSON.parse(String(row.bundle_items_json || '[]')),
    seoTitle: String(row.seo_title ?? ''),
    seoDescription: String(row.seo_description ?? ''),
    primaryImage: String(row.primary_image || images[0]?.url || ''),
    images,
    variants,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapOrderRow(row: Record<string, unknown>, includeAdminNotes = false): Order {
  const id = String(row.id);
  const items = db
    .prepare(`SELECT * FROM order_items WHERE order_id = ?`)
    .all(id)
    .map((it) => ({
      id: String(it.id),
      orderId: String(it.order_id),
      productId: String(it.product_id),
      productName: String(it.product_name),
      productSku: String(it.product_sku),
      productImage: String(it.product_image),
      selectedColor: String(it.selected_color ?? ''),
      selectedSize: String(it.selected_size ?? ''),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      originalUnitPrice: Number(it.original_unit_price),
      lineTotal: Number(it.line_total),
    }));

  const statusHistory = db
    .prepare(`SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC`)
    .all(id)
    .map((h) => ({
      id: String(h.id),
      orderId: String(h.order_id),
      status: h.status as OrderStatus,
      statusLabelAr: String(h.status_label_ar),
      note: String(h.note ?? ''),
      actorName: String(h.actor_name),
      createdAt: String(h.created_at),
    }));

  const pRow = db.prepare(`SELECT * FROM payments WHERE order_id = ?`).get(id);

  return {
    id,
    orderNumber: String(row.order_number),
    customerId: row.customer_id ? String(row.customer_id) : null,
    customerName: String(row.customer_name),
    phone: String(row.phone),
    altPhone: String(row.alt_phone ?? ''),
    governorate: String(row.governorate),
    city: String(row.city),
    address: String(row.address),
    buildingNumber: String(row.building_number ?? ''),
    floorApartment: String(row.floor_apartment ?? ''),
    deliveryInstructions: String(row.delivery_instructions ?? ''),
    customerNotes: String(row.customer_notes ?? ''),
    internalAdminNotes: includeAdminNotes ? String(row.internal_admin_notes ?? '') : undefined,
    subtotal: Number(row.subtotal),
    discountAmount: Number(row.discount_amount ?? 0),
    couponCode: row.coupon_code ? String(row.coupon_code) : null,
    shippingFee: Number(row.shipping_fee),
    totalAmount: Number(row.total_amount),
    status: row.status as OrderStatus,
    paymentStatus: row.payment_status as PaymentStatus,
    expectedDeliveryText: String(row.expected_delivery_text),
    reservationExpiresAt: row.reservation_expires_at ? String(row.reservation_expires_at) : null,
    allowUnpaidShipment: Boolean(row.allow_unpaid_shipment),
    items,
    statusHistory,
    payment: pRow
      ? {
          id: String(pRow.id),
          orderId: String(pRow.order_id),
          orderNumber: String(pRow.order_number),
          customerName: String(pRow.customer_name),
          amount: Number(pRow.amount),
          status: pRow.status as PaymentStatus,
          method: String(pRow.method),
          confirmedByAdminId: pRow.confirmed_by_admin_id ? String(pRow.confirmed_by_admin_id) : null,
          confirmedByAdminName: pRow.confirmed_by_admin_name ? String(pRow.confirmed_by_admin_name) : null,
          confirmedAt: pRow.confirmed_at ? String(pRow.confirmed_at) : null,
          verificationNote: includeAdminNotes ? String(pRow.verification_note ?? '') : '',
          createdAt: String(pRow.created_at),
        }
      : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapShippingZoneRow(row: Record<string, unknown>): ShippingZone {
  return {
    id: String(row.id),
    governorate: String(row.governorate),
    cityOrZone: String(row.city_or_zone ?? ''),
    fee: Number(row.fee),
    estimateMinDays: Number(row.estimate_min_days),
    estimateMaxDays: Number(row.estimate_max_days),
    estimateText: String(row.estimate_text),
    isRemote: Boolean(row.is_remote),
    isActive: Boolean(row.is_active),
    deliveryInstructions: String(row.delivery_instructions ?? ''),
  };
}

export function mapDiscountRow(row: Record<string, unknown>): DiscountCoupon {
  return {
    id: String(row.id),
    code: String(row.code),
    type: row.type as 'PERCENTAGE' | 'FIXED',
    value: Number(row.value),
    minOrderAmount: Number(row.min_order_amount ?? 0),
    categoryId: row.category_id ? String(row.category_id) : null,
    productId: row.product_id ? String(row.product_id) : null,
    maxUses: row.max_uses !== null ? Number(row.max_uses) : null,
    usedCount: Number(row.used_count ?? 0),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    isActive: Boolean(row.is_active),
  };
}

export function mapReviewRow(row: Record<string, unknown>): Review {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : undefined,
    customerDisplayName: String(row.customer_display_name),
    rating: Number(row.rating),
    comment: String(row.comment),
    imageUrl: row.image_url ? String(row.image_url) : null,
    status: row.status as 'PENDING' | 'APPROVED' | 'REJECTED',
    createdAt: String(row.created_at),
  };
}

export function writeAuditLog(params: {
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.actorId,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    JSON.stringify(params.metadata ?? {}),
    new Date().toISOString()
  );
}

export function generateNextOrderNumber(prefix: string): string {
  const year = new Date().getFullYear();
  const countRow = db.prepare(`SELECT COUNT(*) as c FROM orders`).get() as { c: number };
  let seq = countRow.c + 1;
  while (true) {
    const candidate = `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM orders WHERE order_number = ?`).get(candidate);
    if (!exists) return candidate;
    seq += 1;
  }
}

export function recordOrderHistory(params: {
  orderId: string;
  status: OrderStatus;
  note: string;
  actorName: string;
}) {
  const label = ORDER_STATUS_META[params.status]?.labelAr ?? params.status;
  db.prepare(`
    INSERT INTO order_status_history (id, order_id, status, status_label_ar, note, actor_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.orderId,
    params.status,
    label,
    params.note,
    params.actorName,
    new Date().toISOString()
  );
}
