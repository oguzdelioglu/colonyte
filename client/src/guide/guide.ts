// The small script of the guide. Without it the page is complete and readable, only less convenient.
import { startAnalytics } from '../usage/analytics.ts';
import { startContents } from './contents.ts';
import { startSearch } from './search.ts';

startContents();
startSearch();
startAnalytics();
