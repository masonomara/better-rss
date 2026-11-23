update public.feeds set title_override = 'The New York Times'
where url = 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml';

update public.feeds set title_override = 'The New Yorker'
where url = 'https://www.newyorker.com/feed/everything';

update public.feeds set title_override = 'NPR News'
where url = 'https://feeds.npr.org/1001/rss.xml';

update public.feeds set title_override = 'xkcd'
where url = 'https://xkcd.com/atom.xml';
