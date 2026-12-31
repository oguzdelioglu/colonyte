// The small script of the guide. Without it the page is complete and readable, only less convenient.
import { startAnalytics } from '../usage/analytics.ts';
import { noteArrival } from '../usage/arrival.ts';
import { startContents } from './contents.ts';
import { startSearch } from './search.ts';

// whoever reads the guide first still came from somewhere
noteArrival();
startContents();
startSearch();
startAnalytics();
