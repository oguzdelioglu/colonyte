/** Stories for two players in four chapters, see shared/adventures.ts. {flower} is a name from `looks`. */
export const adventures = {
  title: 'Adventures',
  note: 'Each story has four chapters. You can take a break after every one and go on another day.',
  heading: '{adventure} · Chapter {n} of {total}',
  next: 'Chapter {n}: {title}',
  begin: 'Begin',
  goOn: 'Go on',
  again: 'Play again',
  prize: 'For both of you at the end: {flower}',
  finished: 'Finished on {date}',
  chapterDone: 'Chapter {n} of {total} is finished',
  done: 'You have finished the adventure',
  newFlower: 'New flower: {flower}',
  newPage: 'A page in your album',
};

/**
 * By the names in shared/adventures.ts.
 * about: on the card of the whole story. text: when the chapter begins. end: when it is finished.
 */
export const stories = {
  sister: {
    title: 'The lost sister',
    about: 'A sister has not come home from the field. Find her and bring her back.',
    chapters: [
      {
        title: 'Her last dance',
        text: 'One of you knows the flowers of her last flight. Dance the way there, then follow the traces of her scent.',
        end: 'Both trails end at the same place. She must be near.',
      },
      {
        title: 'A hunter on the way',
        text: 'Something lies in wait between you and her. One of you keeps it busy, the other one strikes.',
        end: 'The way to her is free.',
      },
      {
        title: 'A sip of nectar',
        text: 'She lies on the fallen log, cold and exhausted. One of you feeds her, the other one warms her.',
        end: 'Her wings are moving again.',
      },
      {
        title: 'The way home',
        text: 'She can fly again, but she tires quickly. One of you shows her the way, the other one stays with her.',
        end: 'Your sister is home, and the whole hive hums with joy.',
      },
    ],
  },
  winter: {
    title: 'The long winter',
    about: 'Bring the colony through the cold, from the last harvest to the first light.',
    chapters: [
      {
        title: 'The last harvest',
        text: 'The days get shorter, and robbers know it too. One of you gathers, the other one keeps watch.',
        end: 'The stores are full. Winter can come.',
      },
      {
        title: 'After the storm',
        text: 'The storm has blown a twig across the entrance. Take one end each and carry it away.',
        end: 'The entrance is free again.',
      },
      {
        title: 'Three cold sisters',
        text: 'Three bees have strayed from the warm cluster and are numb. Only the warmth of both of you wakes them.',
        end: 'All three are back in the warm cluster.',
      },
      {
        title: 'The first light',
        text: 'The first flowers of the year open at night. One of you brings the light, the other one gathers in it.',
        end: 'Winter is over, and the first nectar of the year is in the hive.',
      },
    ],
  },
  home: {
    title: 'A new home',
    about: 'The hive is too small for everyone. Find a hollow tree and lead the young ones there.',
    chapters: [
      {
        title: 'The hollow tree',
        text: 'You are the scouts: fly through the rings in turn, all the way to the hollow tree.',
        end: 'The hollow is dry and has room for everyone.',
      },
      {
        title: 'A blocked door',
        text: 'A twig lies across the hole of the tree. Take one end each and carry it away.',
        end: 'The door of the new home is open.',
      },
      {
        title: 'The call',
        text: 'Beat your wings in turn in front of the hive. Your scent calls everyone who wants to come along.',
        end: 'Six young bees want to come with you.',
      },
      {
        title: 'Moving day',
        text: 'One of you shows the six young bees the way, the other one fetches those that stray.',
        end: 'The old tree is full of life again. You have a second home.',
      },
    ],
  },
};
