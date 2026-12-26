-- Starter data (services, categories, wheels, settings). Never overwrites existing data. All prices are samples.
begin;
insert into duoshop.configs(key, value) values
 ('site_name','DuoShop'),
 ('site_description','XP, streaks, gems, leagues and Super for your Duolingo account. Fast, friendly and easy to order.'),
 ('site_logo',''),
 ('address',''),('phone',''),('email',''),('facebook',''),('zalo',''),('youtube',''),
 ('discord',''),('telegram',''),('tiktok',''),
 ('working_hours','8:00 - 22:00 (GMT+7)'),
 ('home_notification',''),
 ('welcome_modal','0'),
 ('payment.card.active','0'),
 ('payment.card.partner_website','thesieure.com'),
 ('payment.card.partner_id',''),
 ('payment.card.partner_key',''),
 ('payment.card.discount_percent','20'),
 ('payment.bank.active','1'),
 ('payment.bank.webhook_key','')
on conflict (key) do nothing;

with s as (
  insert into duoshop.services(name, slug, icon, color, requires_password, description) values
   ('XP Boost','xp-boost','fa-bolt','yellow',true,'Add XP to your account and climb faster.'),
   ('Streak Builder','streak-builder','fa-fire','orange',true,'Grow your streak or bring a lost one back.'),
   ('Gem Refill','gem-refill','fa-gem','blue',true,'Fill up on gems for hearts, freezes and boosts.'),
   ('League Push','league-push','fa-trophy','purple',true,'Finish the week at the top of your league.'),
   ('Super Duolingo','super-duolingo','fa-crown','green',false,'Join a Super family plan. No password needed.'),
   ('Quests & Badges','quests-and-badges','fa-medal','red',true,'Daily quests, friend quests and monthly badges, done.'),
   ('Course Progress','course-progress','fa-book-open','blue',true,'Move forward in your course, unit by unit.')
  on conflict (slug) do nothing returning id, slug
)
insert into duoshop.service_packages(service_id, name, price, estimated_time)
select s.id, p.name, p.price, p.t from s join (values
  ('xp-boost','1,000 XP',10000,60),('xp-boost','5,000 XP',40000,180),('xp-boost','10,000 XP',70000,360),('xp-boost','50,000 XP',300000,1440),
  ('streak-builder','7-day streak',20000,60),('streak-builder','30-day streak',60000,180),('streak-builder','100-day streak',150000,720),('streak-builder','365-day streak',400000,1440),
  ('gem-refill','1,000 gems',15000,60),('gem-refill','5,000 gems',60000,180),('gem-refill','20,000 gems',200000,720),
  ('league-push','Avoid demotion this week',30000,2880),('league-push','Top 3 this week',90000,2880),('league-push','1st place this week',150000,2880),
  ('super-duolingo','1 month',50000,120),('super-duolingo','6 months',220000,120),('super-duolingo','12 months',380000,120),
  ('quests-and-badges','Daily quests for 7 days',50000,10080),('quests-and-badges','Friend quest',15000,1440),('quests-and-badges','Monthly badge',60000,1440),
  ('course-progress','1 unit',20000,120),('course-progress','5 units',85000,720),('course-progress','1 full section',250000,2880)
) p(slug, name, price, t) on p.slug = s.slug;

insert into duoshop.account_categories(name, slug, description) values
 ('High-Streak Accounts','high-streak-accounts','Ready-made accounts with a long streak.'),
 ('High-XP Accounts','high-xp-accounts','Accounts with plenty of XP and progress.'),
 ('Super Accounts','super-accounts','Accounts with Super Duolingo already active.')
on conflict (slug) do nothing;

insert into duoshop.random_categories(name, slug, description) values
 ('Starter Box','starter-box','A surprise account for a small price.'),
 ('Rare Box','rare-box','Better odds of a strong streak or lots of XP.'),
 ('Legendary Box','legendary-box','Our best surprise accounts.')
on conflict (slug) do nothing;

insert into duoshop.lucky_wheels(name, slug, description, rules, price_per_spin, config) values
 ('XP Wheel','xp-wheel','Spin to win XP for your account.','Each spin costs 10,000₫. When you spin several times at once, one result is drawn and the prize is multiplied by the number of spins. Prizes are added to your DuoShop balance and you can redeem them at any time.',10000,
  '[{"type":"xp","content":"10,000 XP","amount":10000,"probability":2},{"type":"xp","content":"200 XP","amount":200,"probability":20},{"type":"xp","content":"500 XP","amount":500,"probability":20},{"type":"xp","content":"750 XP","amount":750,"probability":18},{"type":"xp","content":"1,000 XP","amount":1000,"probability":18},{"type":"xp","content":"1,500 XP","amount":1500,"probability":12},{"type":"xp","content":"2,500 XP","amount":2500,"probability":7},{"type":"xp","content":"5,000 XP","amount":5000,"probability":3}]'),
 ('Gem Wheel','gem-wheel','Spin to win gems for your account.','Each spin costs 10,000₫. When you spin several times at once, one result is drawn and the prize is multiplied by the number of spins. Prizes are added to your DuoShop balance and you can redeem them at any time.',10000,
  '[{"type":"gem","content":"5,000 gems","amount":5000,"probability":2},{"type":"gem","content":"100 gems","amount":100,"probability":20},{"type":"gem","content":"250 gems","amount":250,"probability":20},{"type":"gem","content":"400 gems","amount":400,"probability":18},{"type":"gem","content":"500 gems","amount":500,"probability":18},{"type":"gem","content":"800 gems","amount":800,"probability":12},{"type":"gem","content":"1,200 gems","amount":1200,"probability":7},{"type":"gem","content":"2,500 gems","amount":2500,"probability":3}]')
on conflict (slug) do nothing;

insert into duoshop.notifications(class_favicon, content)
select * from (values ('fa-bolt','Pay from your balance and track every order in your profile.'),('fa-headset','Need help? Our contact details are at the bottom of the page.')) v
where not exists (select 1 from duoshop.notifications);
commit;
