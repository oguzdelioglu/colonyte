/** Texts of the game guide. `{use}` and other key names become key caps; the remaining placeholders are filled by the page. */
export const en = {
  page: {
    skip: 'Skip to content',
    chapters: 'Chapters',
    search: 'Search the guide',
    noResults: 'No results',
    play: 'Play',
    title: 'Game guide',
    subtitle: 'Everything you need in the hive and the meadow: tasks, animals, seasons and ways to stay alive.',
    back: 'Back to the hive and play',
    metaTitle: 'COLONYTE Guide: tasks, animals, map',
    metaDescription:
      'The COLONYTE game guide: controls, every task, zones, bloom calendar, hunters, abilities, hornets and survival.',
  },
  labels: {
    where: 'Where',
    damage: 'Damage',
    warning: 'Warning',
    health: 'Health',
    skill: 'Skill',
    task: 'Task',
    whatToDo: 'What to do',
    danger: 'Danger',
  },
  units: {
    seconds: 's',
    minutes: 'min',
  },
  chapters: {
    start: 'Getting started',
    hive: 'The hive',
    meadow: 'The meadow',
    tasks: 'Tasks and growth',
    danger: 'Danger',
    hornet: 'The hornet',
    more: 'More',
  },
  sections: {
    start: 'Your first three minutes',
    screen: 'Reading the screen',
    couch: 'Two players, one screen',
    survive: 'Staying alive',
    life: 'Life and jobs',
    way: 'Finding your way in the hive',
    cells: 'Comb cells',
    queen: 'Queen, brood and honey',
    year: 'The year of the colony',
    dance: 'Dances and signals',
    map: 'Map and zones',
    flowers: 'Flowers',
    seasons: 'Day, weather and seasons',
    tasks: 'Every task',
    abilities: 'Levels and abilities',
    lineage: 'Your lineage',
    together: 'Playing together',
    family: 'Families and weekly goals',
    league: 'Honey League',
    events: 'Colony events',
    creatures: 'Hunters and prey',
    combat: 'Combat',
    death: 'Injury, death and rebirth',
    hornet: 'Playing as a hornet',
    questions: 'Questions',
    source: 'Source code',
    chat: 'Chat',
    news: 'What is new',
  },
  start: {
    intro:
      'You need no sign-up. Type a name, be born, and wake up inside a comb cell. The game teaches the first jobs in order. If you do one on your own, it moves on.',
    work: 'Work is done with {use}, and every job needs a new press. Hold the key and let go when the ring enters the bright part: the job finishes at once and earns more skill and a little energy. Keep holding and it finishes slowly for less; let go early and it is lost. Where the ring has no bright part, as on a flower, hold on until it is full. You get to the flower or cell yourself; for the last step {use} lands your bee.',
    protectionTitle: 'Protection for new players',
    protection:
      'In your first {hours} hours of play hornets and robber bees leave you alone, whoever controls them. With open lessons it lasts a little longer. If you sting one of them, it can strike back for {minutes}. The animals of the meadow hunt you from the start, but with {share} of their strength at first; it grows to the full strength within {hours} hours.',
  },
  controls: {
    action: 'Action',
    keyboard: 'Keyboard and mouse',
    touch: 'Touch',
    gamepad: 'Gamepad',
    or: 'or',
    hold: 'hold',
    leftThumb: 'Left thumb',
    rightThumb: 'Right thumb',
    twoFingers: 'Two fingers',
    onScreen: 'On-screen button',
    inPause: 'Pause menu',
    note: 'You can rebind the keyboard under Settings → Controls. The mouse wheel, or a two-finger pinch on the right half of the screen, zooms the camera.',
    pause:
      '{pause} opens the pause menu: energy, health and heat, party, settings, controls, this guide, your other devices and the place for a second player. The meadow lives on meanwhile, so land somewhere safe first. When the chat, the map or the league is open, Esc closes only that.',
    pad: 'Connect a gamepad and press any of its buttons. From then on all texts show its buttons, and the first key or click brings the keyboard back. In menus {continue} chooses, {close} goes back, and the shoulder buttons change the tab. To write, you get a keyboard on the screen. The cards for tasks and abilities are on the left, upper and right arm of the cross.',
    padSettings:
      'Settings → Controls has a part for the gamepad: let two buttons change places, set how fast you look around and the dead zone of the sticks, swap the sticks, or choose how the buttons are drawn. If a gamepad does something else than the game shows, “Set up the buttons” asks for each button once. When the gamepad loses its connection, the game pauses.',
  },
  screen: {
    card: 'Task card',
    cardNote: 'What to do, your progress and the distance to the target.',
    compassNote: 'Where your task and the hive are. Arrows also show the way now and then, and always with {vision}.',
    colony: 'Colony',
    colonyNote: 'Season, time, population, honey, hornets around and your place in the Honey League.',
    mapNote:
      'Your surroundings, seen from above, and in the hive the three combs. {map} opens the map of the whole meadow with all zones.',
    gauges: 'Body gauges',
    gaugesNote:
      'Energy, health, heat; crop and pollen baskets above. The drop counts the tasks up to the next royal jelly. Behind your abilities a cell fills up on the way to the next one.',
    dash: 'Dash',
    dashNote: 'When the cell is full you can dash again.',
    marker: 'Target marker',
    markerNote:
      'Marks the spot. The flower or cell itself blinks too. A hollow mark stands where the way leads around a comb.',
    prompt: 'What you can do',
    promptNote: 'What you can do with the thing nearby, and which key does it.',
    alt: 'The game screen',
  },
  couch: {
    intro:
      'Two people can play at the same screen: choose “Two players” on the start screen, or “Add a second player” in the pause menu. The screen divides into a left and a right half, each with a bee and menus of its own, so one of you can read the map while the other one fights. The second player begins beside the first one and is in the party at once.',
    shared:
      'You share your tasks: the strip between the halves shows what the two of you are doing, and whatever one of you does counts for both. {together} shows everything else that you can do with each other.',
    alt: 'A screen in two halves: on the left a bee above the meadow, on the right a bee on the comb, and between them a strip with the task of both',
    caption:
      'One task for both: one of you gathers nectar, the other one stores it. Each half shows the keys or buttons of the player in front of it.',
    devicesTitle: 'Who plays with what',
    devices:
      'One of you takes keyboard and mouse and the other one a gamepad, or you both take a gamepad. Press a button of a free gamepad, and it belongs to the half that still waits for a player. Under Settings → Two players the devices change hands and the halves change sides. When a gamepad loses its connection, only its own half pauses. When one of you leaves, the other half fills the screen and the game goes on.',
    earsTitle: 'An ear for each',
    ears: 'Share a pair of earphones: the left ear hears only the left half, and the right ear only the right half. With two loudspeakers it is the same. Under Settings → Two players you can try each ear, let the ears change places, or let both of them hear everything.',
    peopleTitle: 'Several people in one browser',
    people:
      'Up to {n} people can share a browser. Everyone has a life, a name and settings of their own. The name at the top of the start screen opens the list of those who play here. A guest is forgotten when the window is closed.',
    childTitle: 'The profile of a child',
    child:
      'Made for small children who play beside you: no chat and no ranking, strangers cannot send invitations, the name comes from a list, and a child is always a bee. Enemies do half the damage, and hornets that are players cannot hunt it. Only a grown-up can turn the profile off: the game asks for a multiplication.',
    tvTitle: 'On a television',
    tv: 'Connect the computer with an HDMI cable and turn on the game mode of the television, or you see every move too late. Then switch on “Television” under Settings → Two players: everything gets larger and keeps away from the edges. The browser inside a television and wireless screen mirroring are too slow for two pictures.',
  },
  survive: {
    intro: 'A bee worries about three things: fuel, heat and wings.',
    symptom: 'Symptom',
    why: 'Why',
    energyWhy: 'Flying burns energy, sprinting burns about three times as much. Cargo adds to it.',
    energyDo:
      'Drink nectar, eat honey in the hive, or ask a nurse for food. If none is near, land and hold {use}: your bee sips dew and recovers up to {limit} energy in about {seconds} seconds.',
    cold: 'Cold',
    coldWhy: 'Below {takeoff} °C you cannot take off; below {sustain} °C you cannot stay in the air.',
    coldDo:
      'Press {up}: you shiver until you are warm, then you take off. {warm} warms you without a flight. Work on flowers, the sun and flying keep a dry bee warm. Night, winter and rain cool you down.',
    hot: 'Overheating',
    hotWhy: 'Sprinting for long on a hot day.',
    hotDo: 'Land and rest, or collect water. Water in your crop cools you.',
    wet: 'Wet wings',
    wetWhy: 'Rain and the pond. A soaked bee cannot fly.',
    wetDo:
      'Press {up}: you shake the water off. In the rain you soon get wet again, so shelter under a tree or in the hive.',
    healthWhy: 'Attacks, poison, cold and extreme heat.',
    healthDo: 'You heal quickly in the hive. Being groomed or fed by another bee helps too.',
    wings: 'Wing wear',
    wingsWhy: 'It builds up with every flight and never heals. Sprinting and foraging too young speed it up.',
    wingsDo: 'Sprint only when you need to. Old bees fly slower.',
    hungerNote:
      'Hunger alone cannot kill a player. It never takes you below 15 health, so you can always land and recover.',
    takeoffTitle: 'When your bee does not take off',
    takeoff:
      'Press {up} once. Your bee takes off, or the game says at once what keeps it on the ground. A cold, wet or dazed bee needs no second press: it takes off by itself as soon as it can. In the air the same words warn you before you have to land.',
    message: 'What you read',
    outcome: 'What happens then',
    coldThen: 'Your bee shivers until it is warm enough. That takes a few seconds.',
    wetThen: 'It shakes the water off, which takes a few seconds as well.',
    stunnedThen: 'It comes to itself after a heavy blow.',
    tiredThen: 'Its energy is used up. Hold {use}: it drinks from the flower it sits on, or it rests.',
    clungThen: 'Only as a hornet: the bees on your body hold you down. Shake them off with {dash}.',
  },
  hive: {
    days: 'days {from}–{to}',
    life: 'One bee day is {day} and a whole life is {n} bee days: {total} of active play. When you leave, your bee sleeps in its cell and does not age.',
    age: 'Age never locks a job, it sets how well you do it. Work that fits your age goes at full speed, anything else at about three quarters. You may fly from your first minute on.',
  },
  way: {
    intro:
      'Three combs hang side by side in the hive, and the bees work on both sides of each. What is on the other side of your comb is only as far away as the wax is thick, but you have to go around an edge to get there.',
    alt: 'A bee on the comb. At the edge of the comb stands a hollow mark with the words “On the other side”',
    caption:
      'The goal is on the other side of this comb. The mark at the edge shows where to go around, and the small map shows that side in gold.',
    mark: 'You can go straight to a golden mark, because there is no wax in between. A hollow mark with a dashed rim stands at the edge around which the way leads. “{behind}” is written on it when the goal is at the back of your own comb. For a goal on another comb you read “{left}”, “{middle}” or “{right}”, named as you see them when you come in.',
    map: 'In the hive the small map shows the three combs from above, with the entrance at the bottom. The side with your goal shines in gold, and you see yourself, your friends and the queen. The task card tells you the same place in words.',
  },
  cells: {
    alt: 'Brood cells: eggs, curled larvae and capped cells',
    caption:
      'Brood: small white eggs, curled larvae and wax-capped cells. The yellow frame marks the cell your task points to.',
    cell: 'Cell',
    looks: 'What it looks like',
    use: 'What you can do',
    clean: 'Clean',
    cleanLooks: 'Empty and shiny.',
    cleanUse: 'Unload nectar or pollen. The queen lays here.',
    dirty: 'Dirty',
    dirtyLooks: 'Dark floor with wax debris.',
    dirtyUse: 'Clean it, or carry the waste out.',
    egg: 'Egg',
    eggLooks: 'A small white rod.',
    eggUse: 'Becomes a larva after {time}.',
    larva: 'Larva',
    larvaLooks: 'Curled and white. Hungry ones shrink.',
    larvaUse: 'Feed it royal jelly. Lasts {time}; neglected larvae die.',
    capped: 'Capped brood',
    cappedLooks: 'Matte wax cap.',
    cappedUse: 'A new bee emerges after {time}.',
    royal: 'Queen cell',
    royalLooks: 'Long and bulky. It hangs out of the comb like a peanut.',
    royalUse: 'Feed the young queen in it with royal jelly.',
    pollenLooks: 'Colourful and grainy.',
    pollenUse: 'Eat it to make royal jelly.',
    nectarLooks: 'Shiny and liquid.',
    nectarUse: 'Fan over it to ripen honey. Drink it when hungry.',
    honeyLooks: 'Sealed and golden.',
    honeyUse: 'The winter store. Eat it when hungry.',
    worn: 'Broken',
    wornLooks: 'Cracked wax with dark holes in it.',
    wornUse: 'Mend it with wax, because nothing can be stored in it. Cells break with age and in hard frost.',
  },
  queen: {
    alt: 'The queen laying an egg',
    caption: 'The queen walks the middle comb and lays into clean cells.',
    hunger:
      'The better the queen is fed, the more eggs she lays. One who never goes hungry lays almost twice as many as a hungry one. Feed her with royal jelly.',
    death: 'If the queen dies, no eggs are laid until the colony has raised a new one. You can help with that.',
    warmth: 'Brood needs 34–35 °C. Spread water on the comb in summer, shiver in winter.',
    raised: 'A player born from a larva you fed starts stronger and learns your name.',
    panel:
      '{colony} shows how the colony is doing: population, honey, pollen, brood, temperature, entrance seal and how well the queen is cared for, beside the Honey League.',
  },
  year: {
    intro:
      'A colony lives by the year. In spring it grows, and it divides when the hive gets too small. In summer and autumn it fills its stores, and in winter it keeps warm until the flowers are back. One year takes {n} hours.',
    season: 'Season',
    hive: 'In the hive',
    outside: 'Outside',
    winterHive: 'The bees draw together and live on honey. In the first weeks the queen lays no eggs at all.',
    winterOutside: 'No flowers until the first crocuses open. The nest of the hornets is empty.',
    springHive:
      'The queen lays the most eggs of the year. From the middle of the season on, a crowded hive wants to divide.',
    springOutside: 'One kind of flower after the other opens. A young hornet queen founds her nest.',
    summerHive: 'There are more bees than at any other time, and more work.',
    summerOutside: 'Nearly everything is in bloom. The nest of the hornets grows with its prey.',
    autumnHive: 'The queen lays fewer and fewer eggs. What is stored now has to last through the winter.',
    autumnOutside: 'The sunflowers wither, and ivy is the last to bloom. The frost ends the nest of the hornets.',
    swarmTitle: 'The swarm',
    swarm:
      'When there are more bees than the hive has room for, the colony wants to divide. This happens between the middle of spring and the middle of summer. Young queens grow up in the comb, and {colony} shows when the swarm is ready.',
    leaving:
      'On a sunny morning the old queen leaves with almost half of the bees. They pour out of the entrance, hang on the trunk like a beard, and then set off for a hollow tree behind the hive.',
    beardAlt: 'Hundreds of bees hanging on the bark of the tree beside the entrance',
    beardCaption: 'The bees gather around their queen. Soon they set off, so stay near.',
    swarmAlt: 'A cloud of bees around a queen in flight, with the hive tree behind them',
    swarmCaption:
      'The queen flies in the middle of her bees. Your compass shows where she is, and she knows the way to the tree.',
    escort:
      'The queen only flies on while somebody is within one metre of her. Alone she waits in the air, and when the time is up she turns back and tries again later.',
    raiders:
      'Hornets attack her three times on the way. As long as one of them is near, the swarm flies at half its speed. Sting them away from her.',
    lost: 'If she dies, her bees come home without her, and no other swarm leaves this year.',
    won: 'When the swarm has moved in, there is room in the hive again. A young queen takes over, and everybody who flew with the swarm gets 30 skill.',
    ofHornets: 'Players on the side of the hornets hear of the swarm as well. They win when they bring the queen down.',
    queenTitle: 'A new queen',
    queenAlt: 'A queen cell hanging out of the comb, with bees beside it',
    queenCaption: 'A young queen grows up in a large cell of her own. It gets longer the further she is.',
    queen:
      'When the old queen has left or died, no eggs are laid until a young one hatches. Up to four of them grow up at the same time on the middle comb. Without help it takes eight minutes. Every portion of royal jelly makes it almost a minute shorter, and the one that was fed last becomes the queen.',
    winterTitle: 'Getting through the winter',
    winterAlt: 'Snow in the entrance of the hive',
    winterCaption: 'Snow drifts into the entrance. Somebody has to push it out.',
    winter:
      'The stores have to be full when the winter begins, and a larger colony needs more honey: {colony} tells you whether there is enough. In the cold the bees draw together into a cluster and shiver. Every cluster loses heat, a small one the most, and bees with empty stores cannot heat at all. This is what the winter brings, and what you can do:',
    snow: 'Snow',
    snowNote: 'It fills the entrance, and the hive gets cold and damp. Land in it and push it out.',
    numb: 'Numb bees',
    numbNote: 'Some bees stray from the cluster and can no longer move. Walk up to one and warm it.',
    sealed: 'Sealed honey',
    sealedNote: 'Open full honey cells for the others. Each one warms the cluster for a while.',
    mild: 'Mild hours',
    mildNote:
      'On a mild day the bees go out for a cleansing flight. Whoever is dry and well fed can fly in winter too.',
    frostNote:
      'It suddenly gets 9 °C colder. Shiver on the comb: side by side, every second counts one and a half times. If too few keep the cluster warm, bees and brood freeze, and cells break.',
    mouseNote:
      'It comes in for honey and pollen and breaks cells. It does not fit through a narrow entrance, so bring resin in autumn.',
  },
  dance: {
    intro: 'You communicate as bees do, by dance and scent. For words there is the chat.',
    diagram: 'Waggle dance diagram',
    up: 'Up = direction of the sun',
    find: 'Find a good patch and return to the hive.',
    begin: 'Start in the middle of the comb with {dance}.',
    read: 'The angle of the waggle run shows the direction relative to the sun; its length shows the distance.',
    follow: 'Players walking behind you get the spot marked on their compass.',
    earn: 'For one place the first three rounds earn skill, and so does every bee that learns the way from you. After another flight to the flowers it is worth telling again.',
    wheel: '{wheel} opens the wheel. Everyone nearby sees your signal in their own language.',
  },
  map: {
    alt: 'Map of the meadow',
    honeydew: 'Honeydew',
    north: 'N',
    caption:
      'Drawn from the world itself: every dot is a real flower, and the white dots are spider webs. Select a zone to jump to its description.',
    size: 'The world is {size} by {size} metres. You are 1.4 centimetres long, so crossing it takes about a minute and a half.',
  },
  zones: {
    clover: 'Right outside the hive. The safest nectar.',
    lavender: 'Rich nectar, but mantises wait among the flowers.',
    poppy: 'No nectar, plenty of pollen. A lizard snaps up low flyers.',
    sunflower: 'The most rewarding flowers. Tall, and far from home.',
    daisy: 'Both nectar and pollen. Watch for crab spiders.',
    garden: 'Pots, a fence and a bird bath. Sprayed on some mornings.',
    pond: 'Water is here, between reeds that you can land on. Frogs on the lilies, dragonflies above.',
    forest: 'Resin, honeydew and ivy, along with webs, ants and the hornet nest.',
  },
  flowers: {
    none: 'none',
    calendar: 'Bloom calendar',
    flower: 'Flower',
    intro:
      'Every flower has its season. An empty one refills within minutes. {vision} switches on bee vision: full flowers glow with ultraviolet guides.',
    gold: 'Now and then golden dew glitters on a flower near you, and only you see it. You find one after at most {n} different flowers and have {seconds} seconds to get there. It gives {xp} skill, {energy} energy and {hp} health.',
    haul: 'From {from} different flowers on, a flight earns a bonus, and it grows faster with every new one, up to {full} flowers. It is paid when your load is stored in the hive. If you are knocked down on the way, you lose the bonus and half of the load. The lessons at the beginning are free of this.',
  },
  gathering: {
    title: 'Gathering and unloading',
    flower:
      'Land on a flower and hold {use}. The ring around the key fills, and what you take flies into its gauge sip by sip. When the ring is full and shows a check mark, the flower has nothing more for you: “{empty}”. The next flower that is worth the way shines for a moment.',
    full: 'When you have no more room you read “{nectar}” or “{pollen}”, and the mark of the hive shows the way home.',
    store:
      'On the comb one press unloads both, nectar and pollen, also into free cells a little further away. Water, resin and honeydew, a meal and a rest end in the same way.',
  },
  seasons: {
    length:
      'A day lasts {day}, of which {night} are night, and a year {n} hours, the same for everyone. Winter starts every four hours, at 02:00, 06:00, 10:00, 14:00, 18:00 and 22:00 UTC.',
    night:
      'Nights are cool, but you only cool down while you stand still. The moon and the open flowers give light, fireflies lead to flowers full of nectar, and moths come to the hive. Other gathering waits for the morning, unless a friend holds a lantern for you.',
    rain: 'Rain weighs wings down. Head home when the sky darkens.',
    winter:
      'In winter there are no flowers until the first crocuses open. You can still fly while you are dry and well fed.',
    colony: 'What the seasons mean for the hive is told under “The year of the colony”.',
  },
  tasks: {
    farZone: 'far zone',
    byZone: 'By zone',
    intro:
      'After each task you get three options. Pick one with a number key or a tap; if you do nothing, the first one starts. Tasks follow your age, the season, the weather and what the colony needs.',
    streak:
      'Finishing tasks in a row builds a streak worth {share} more reward per step, up to 5. Skipping or being knocked down resets it. Swap a task you dislike with {skip}.',
    levels: 'Each job has 5 levels ({levels} skill), and every level makes that work {share} faster.',
    abilities:
      'Abilities come with the skill that you gain in this life, whatever the job: at {at} you choose one of three. One that you have inherited takes the place of the first. A life has room for {n} abilities, and your lineage opens {more} more places.',
  },
  lively: {
    title: 'Livelier tasks',
    intro:
      'Seven of ten tasks lead out of the hive, by day and at night, and the next one always asks for something else than the last. The tasks here come most often. Each of them has an animal, a bee or a place of its own, and you can do them alone or with your party.',
    home: 'Livelier tasks in the hive',
    outside: 'Livelier tasks in the meadow',
    night: 'Tasks of the night',
    youngAlt: 'A bee flies towards a golden ring, with three young bees beside it',
    youngCaption: 'First flight of the young: they keep beside you, and a ring counts when nobody is missing.',
    lightsAlt: 'A bee follows a firefly at night, and around them the flowers glow',
    lightsCaption: 'Firefly trail: the light goes ahead and waits for you, and the flowers shine in the dark.',
  },
  synergies: {
    title: 'Abilities that work together',
    intro:
      'Two abilities that belong together open an extra effect. The card of a new ability tells you when it completes a pair, also with the ability you inherited.',
  },
  lineage: {
    intro:
      'A bee dies, its lineage stays. The points of all your lives, as a bee and as a hornet, add up to a level that never falls. You open it on the start screen, in the pause menu and beside the Life Card.',
    alt: 'The tree of inheritance with its branches',
    caption: 'Every branch tells you what its points do right now. The two large cells are its gifts.',
    level: 'Level',
    points: 'Points',
    places:
      'A life has room for {n} abilities. Level {first} opens a place for one more, and level {second} for another.',
    treeTitle: 'The tree of inheritance',
    tree: 'Every level gives a point to the tree of your bee and one to the tree of your hornet, until all branches are full: at level {bee} for the bee, and at level {hornet} for the hornet, which has three branches. You give the points out whenever you like. Between two lives, on the Life Card and until you leave your first cell, you can take them all back and try another way to live.',
    strength: 'A full tree makes a bee about a quarter stronger in a fight. A well-timed dodge still counts for more.',
    fair: 'Beating a player whose lineage is more than {n} levels below yours brings no points.',
    notebook:
      'The notebook keeps the first time of everything that you find and do, {n} entries in all. Each one gives points to your lineage, but none for the Honey League. For the special moments that are still missing it tells you how to get there.',
    page: 'Page',
    entries: 'Entries',
    each: 'Points each',
    album: 'The card of every life you finish goes into the album: the latest {latest} and the best {best}.',
    looks: 'Some levels open a new look for your bee and your hornet. Everybody sees it, and it gives no advantage.',
    opens: 'Opens at level',
  },
  together: {
    intro:
      'Two members of a party who play side by side grow a bond. It belongs to the two of you and not to your bees: it outlives every life, and it never fades, however long you stay away.',
    alt: 'Two bees beside each other in front of a golden ring',
    caption:
      'A relay race: you fly through the golden ring, the other player through those in its own colour. The five small cells below the name show how strong the bond is.',
    grow: 'Every minute within {metres} metres of each other gives 1 point, an activity for two gives {task}, a task you share {shared}, a rescue {rescue}, and warming the other one {warmth}. A minute in which one of you does nothing does not count.',
    step: 'Step',
    points: 'Points',
    gift: 'What it gives',
    sharedTitle: 'Shared tasks',
    shared:
      'At one screen you have the same task from the start. Whatever one of you does counts for both, so one can gather while the other one unloads. For two players most goals are {n} times as large as for one, which leaves less to do for each of you. At the end whoever has helped gets the whole reward. So does everyone who was within {metres} metres of a helper and has done anything at all in the last {seconds} seconds.',
    sharedStrip:
      'The strip between the two halves shows the task. Each of you fills the bar from your own side, and where the two colours meet the task is done.',
    sharedParty:
      'A party at several screens can do the same: switch on “{share}” in the window “Together”. When somebody is new to the game, you do the first lessons together. What nobody can do for somebody else, such as chewing a way out of the cell, is called “{escort}” for the others: staying near is enough for the reward.',
    warmingTitle: 'Warming a friend',
    warming:
      'When somebody in your party is “{cold}”, the list of the party says so. Stand beside your friend and hold {use}: you both shiver, and a few seconds later your friend can fly again. For {seconds} seconds after that, both of you cool down much more slowly, and so do friends who sit close together. Hornets can do this as well.',
    tasksTitle: 'Activities for two',
    tasks:
      '{together} opens the window “Together”. It shows everything that the two of you can do right now, and what the rest is waiting for. With a gamepad it is the middle of the signal wheel, and on every device it is in the pause menu. At one screen an activity begins as soon as one of you chooses it, otherwise the other one is asked first. Each of you gets a part of the same task, while your own task waits, and in the end both get the whole reward. After {time} side by side the game suggests something by itself.',
    loadAlt: 'Two bees fly side by side above the daisies and hold a twig at its two ends',
    loadCaption: 'The heavy load: each of you holds one end, and it only gets home if you fly together.',
    end: 'You have {time} for it. {skip} ends the activity for both. It is also over when one of you dies or loses the connection for longer.',
    contestsTitle: 'Friendly contests',
    contests:
      'Here you play against each other. Both of you fly equally fast, however strong your bees are, and both get the whole reward, whoever wins. The window of your bond keeps the score.',
    who: 'For whom',
    relay:
      'The clock starts at the first ring. While one of you flies, the other one is already on the way to the ring after it. The bond remembers your best time.',
    mouth:
      'Whoever has half a crop first is the one who gives. Stand face to face on the comb, and the giver holds {use}.',
    find: 'One of you has to know a good patch already. After {n} rounds of the dance you both fly there and harvest.',
    decoy: 'A hit only counts while the animal is after the other one. Whoever it is after slips aside with {dash}.',
    cluster: 'For winter, night and rain. Stand side by side on the comb, and both of you hold {warm}.',
    harvest: 'Nothing counts while the guard is more than {distance} cm away. {n} stings drive the robber away.',
    carry:
      'The load makes you slow, and whoever pulls away from the other one gets slower still. With more than {distance} cm between you, one of you loses the twig, and its end has to be caught again.',
    lantern: 'For the night. The light reaches {distance} cm, and nothing that is gathered outside it counts.',
    convoy:
      'A ring only counts when all of them are near you. {n} times one strays: whoever flies at the end goes to it and touches it.',
    duet: '{n} beats in all. One that is missed does not count, and then it is the turn of the other one.',
    ringrace: 'The ring in the colour of the other one shows how far they have come.',
    pollenrace: 'Full baskets hold nobody up: whatever you gather is weighed at once.',
    tag: 'For {n} seconds after a touch nobody can be caught. The field reaches {distance} cm around the beam of light, and farther away no second counts for you.',
    adventures:
      'An adventure is a story in four chapters for two bees, and every chapter is an activity for two. You find them in the window “Together”, on a page of their own. After a chapter the game asks whether you want to go on. You can also stop there and go on weeks later: the two of you keep your place in every story.',
    adventuresEnd:
      'At the end of a story both of you may wear a flower that there is nowhere else, your bond gets {n} more points, and each of you finds a page with a picture of both bees in the album. Every story can be played again.',
    storyAlt: 'The album page of “{story}”: two bees with the same flower, and below them the four chapters',
    story: 'Story',
    chapters: 'What it is about, and its chapters',
    flower: 'Flower for both',
    storyTasks:
      'Most chapters are activities that you know, at another place or with other rules. These three are only in the stories:',
    trail:
      'Each of you has {n} traces. Stay within {distance} cm of one for a moment, and you smell where the next one is.',
    care: 'Whoever has half a crop first is the one who feeds. The other one sits within {distance} cm of the sister and shivers.',
    wake: 'Both of you have to warm the same bee, the second one at most {n} seconds after the first one.',
  },
  family: {
    intro:
      'A party ends when you leave the game. A family stays: after a month it is still there, with everything you have done for it. Up to {n} players belong to one, and honey bees and hornets can be in the same family.',
    alt: 'A wax seal in the comb with lit cells around it, and sleeping bees beside it',
    caption:
      'The corner of a family in the comb: its seal, a lit cell for every level, and the members who are not playing right now, asleep side by side.',
    foundTitle: 'How a family begins',
    byHand:
      'Open the pause menu, choose “{family}”, and give it a name and a seal. From the same window you can ask people from your party, your friends, those at home with you and everybody on your side. They have {seconds} seconds to say yes.',
    byOffer:
      'It also begins by itself: when you have played side by side for {home} at home, or for {apart} with somebody elsewhere, the game asks both of you whether you want to be a family. One key from each of you is enough.',
    head: 'Whoever founds the family is its head, and changes name and seal. When the head leaves, the one who has been in it for the longest time takes over. Only somebody from the same home can bring a child into a family. A child cannot leave it alone: that is up to the head of the family.',
    cornerTitle: 'Your corner of the comb',
    corner:
      'The seal of the family hangs in the comb of the hive. Around it sleeps everyone who is not playing at the moment, and there they wake up when they come back. Press “{show}” in the window of the family, and a mark leads you there. Hornets have a nest of their own, so only honey bees sleep in the corner.',
    levelTitle: 'The level of the family',
    levels:
      'Every point that a member earns for the league also counts for the family, and the level never falls. Each level lights one more cell around the seal, up to {n}. Some levels give the seal a finer rim:',
    rim: 'Rim of the seal',
    wax: 'Plain wax',
    leaves: 'Leaves',
    silver: 'Silver',
    gold: 'Gold',
    light: 'Gold in a wreath of light',
    goalsTitle: 'Goals of the week',
    goals:
      'Every Monday at 0:00 UTC brings {n} goals for you and one for your family. They count what you do anyway. Each of your three is worth {points} points for your lineage. When your family reaches its goal, everyone who has helped gets {lineage} points for the lineage, and the family itself {family}. Below level {level} of the lineage, goals are half as large.',
    goalList: 'The goal of a family grows with the number of its members. Your own three come from this list:',
    goal: 'Goal',
    who: 'For whom',
    everybody: 'Everybody',
    away: 'When you come back after an hour or longer, a card tells you what has happened in the family meanwhile. Its chronicle keeps who has joined, who has played, and what you have reached together.',
  },
  howTo: {
    clean: 'Dark cells are dirty. Press again for each one and release in the bright part.',
    groom: 'Just walk up to the glowing bee. It waits for you.',
    trash: 'Take the waste, leave through the entrance and fly to the light beam. It drops by itself.',
    moth: 'The moth wanders on the comb. Walk up and hold attack.',
    feed: 'You need royal jelly. If you run out, eat pollen first.',
    queen: 'Approach the queen on the middle comb. No other cell work gets in the way while she is near.',
    give: 'With nectar in your crop, go to a hungry bee. Each press gives one sip.',
    warm: 'Appears in winter and cold spells. Shiver in the middle of the comb.',
    royal: 'Comes only while young queens grow up. Their large cells hang on the middle comb.',
    thaw: 'They sit still, away from the others. Who is warm again goes back to the cluster.',
    build: 'Work at the edge where finished cells end.',
    repair: 'You need wax. Broken cells are dark and cracked.',
    honey: 'Fan over a nectar cell that is more than half full.',
    uncap: 'Comes only in winter. Look for full, golden cells.',
    snow: 'Comes after snowfall. Every press pushes out one load.',
    airing: 'Comes on mild winter days. Fly to the beam of light and straight home again.',
    guard: 'Land at the entrance and hold your post.',
    resin: 'Take resin at the forest edge and spread it at the entrance.',
    ant: 'Two stings stop an ant.',
    crab: 'Turn on bee vision and look for the red trace on a flower.',
    dodge: 'Dash while the warning ring closes. Do it twice.',
    mantis: 'Come from behind and strike after a dodge.',
    lizard: 'Approach from above and dodge its leap.',
    dragonfly: 'Let it come, slip aside, then strike.',
    nectar: 'Sunflowers, ivy and lavender hold the most.',
    pollen: 'Poppies and sunflowers carry the most.',
    trip: 'A full crop or full baskets complete the load.',
    race: 'The clock starts at the first ring. There are three courses, and your best flight on each comes along as a see-through bee. Beat it for extra skill.',
    dew: 'Found on pine trunks, even when flowers are scarce.',
    dance: 'You must have found a good patch first.',
    water: 'The bird bath is in the human garden.',
    defend: 'Comes by itself when the hive is attacked.',
    rescue: 'Comes when someone nearby is hurt. You have {n} seconds.',
    breeze: '{n} beats, each faster than the last. One that comes too early or too late does not count.',
    hungry: 'The antenna that glows more shows the side. The stronger the smell, the nearer the larva.',
    shift:
      'They land at the lower edge of the comb near the entrance, and each of them waits {n} seconds. When your crop is full, store the nectar first.',
    inspect:
      'Only the smell is sure, but a robber cannot stand still like the others. Two stings are enough to drive it away.',
    beetle:
      'It runs away from you. Drive it to the edge of the comb, wait until it stops for breath, and press {use} right beside it. From farther away you only startle it.',
    young:
      'They fly beside you, so do not hurry. A ring counts only when all of them are with you. Touch one that has strayed, and it comes back.',
    stray:
      'Stay for a moment in each of the {n} violet clouds. At the end of the trail she sits on a stone: give her nectar from your crop, or hold {warm} beside her.',
    scout: 'Your antennae lead you here as well. Then go home and dance in the middle of the comb with {dance}.',
    butterfly: 'You need no key, only fly into it. It swerves again and again: do not follow it, cut the corner.',
    cobweb:
      '{n} threads hold her, and each of them takes one press of {use}. The spider sets out when you come near, and the web holds you as well.',
    skim: 'The reeds are as solid as they look, and you can rest on them. Frogs sit on the lilies beside the way.',
    lights: 'It waits for you at {n} places. The flower at the end glows in the dark.',
    mothhunt: 'Keep watch in front of the entrance and fly into each one that comes out of the dark. It takes {n}.',
  },
  league: {
    intro:
      'Everything that earns skill also earns points for the ranking: 1 skill is {points} points. Only players take part, never bots.',
    week: 'Starts from zero every Monday at 0:00 UTC, so a newcomer can win it.',
    all: 'Adds up all your lives, as a bee and as a hornet. Death takes no points away.',
    families:
      'What all members of a family have earned this week. A family needs {members} members and {points} points. You can report a bad name there: after a few reports it is hidden until somebody has looked at it.',
    champions:
      'The best player of last week, the first three of the last {weeks} weeks and of the last {years} years of the colony, and the trophies that you have won yourself.',
    enter: 'You enter the ranking with {n} points. On the start page, tap a player to see title, job and deeds.',
    panel:
      'In the game, {colony} opens the ranking: your place, whom you can pass next, and which task is enough for it. The keys 1 to 4 change the page. The first hundred of the week carry a badge beside their names: three crowns, then purple, gold, silver and bronze.',
    tiers: 'The best hundred stand in six tiers. The badge beside your name has the colour of yours:',
    tier: 'Tier',
    places: 'Places',
    titles: 'Your title follows your points of all time:',
    title: 'Title',
    resultsTitle: 'When the week is over',
    results:
      'The places of a week are written down on Monday. You are told how you did, at once or at your next visit, and the best ten get points for their lineage. The best player of all wears a golden crown for seven days, and everyone can see it. During that time the crown takes the place of a flower.',
    crownAlt: 'A honey bee with a small golden crown beside a daisy',
    crownCaption: 'The crown of the week. Only one player at a time wears it.',
    championsAlt: 'The page with the champions: the best of last week, earlier weeks, and the years of the colony',
    championsCaption: 'The page “Champions” keeps the winners. On the right you see how this year is going for you.',
    year: 'A second race runs in every year of the colony. It ends when winter begins, every {n} hours, and then everybody hears how the colony has done: its bees, its honey, its swarms, the events that were won, and the nest of the hornets. To have a place in it you need {points} points.',
    prizes: 'This is what the best ones get for their lineage:',
    prizeOfWeek: 'Week',
    prizeOfYear: 'Year of the colony',
  },
  surge: {
    title: 'Royal jelly',
    text: 'A drop of royal jelly is ready after every {n} tasks. Lessons do not count, and skipping a task takes nothing away. Take it with {surge}: for {seconds} seconds you fly {speed} faster, flying costs no energy, and blows hurt {damage} less. You can keep one drop at a time, so choose the moment well. Others see the golden sparks behind you.',
  },
  events: {
    intro:
      'Every few minutes the whole colony gets a shared goal that scales with the number of players. If you helped and it succeeds, you earn +30 energy, +25 health and +14 skill, and for the swarm even +30. Your help counts even if your bee dies before the end.',
    event: 'Event',
    what: 'What happens',
    time: 'Time',
    flow: 'A field is overflowing. Every sip you take there counts.',
    swarm: 'Dragonflies hunt over a field. Strike or dodge them.',
    storm:
      'A storm closes in on the hive from all sides. It is announced {warning} seconds before. Outside it slowly takes health, but never the last {floor}. Whoever is in the hive at the end gets the reward, and the bonus of every flight is worth double until then. The circle on the map shows how far it has come. Beginners in their lessons are spared.',
  },
  creatures: {
    dragonflySwarm: 'dragonfly swarm event',
    intro:
      'A closing ring appears over any animal about to strike. Slip away with {dash} before it closes. A red marker means it is after you.',
    hornetWhere: 'Hive entrance, meadow',
    perSecond: '13 per second',
    birdWhere: 'Above 2.3 metres, by day',
    moth: 'It chews the comb and does not attack. It flees when you come close. At night others come flying to the entrance.',
    mothWhere: 'The hive, mostly at night',
    beetle: 'It is after the honey. No sting goes through its shell: it has to be grabbed and carried out.',
    beetleWhere: 'The comb, when its task has begun',
    butterfly: 'Harmless and quick. It flees in zigzags and gives up after {n} touches.',
    butterflyName: 'Butterfly',
    butterflyWhere: 'The meadow, by day',
    robberWhere: 'Hive entrance, most often in late summer',
    mouse:
      'It eats honey and breaks the comb. It is too large to be killed, but enough stings drive it away. Sting it from behind. When it rears up it is about to bite everybody near the spot it looks at, so fly off.',
    mouseWhere: 'The hive, from late autumn to early spring',
    grub: 'Prey for hornets. Bees leave it alone.',
    spray: 'Pesticide cloud',
    sprayNote:
      'The human garden is sprayed on some mornings. You are warned 12 seconds ahead, and the cloud lasts almost a minute and a half. If you are inside, climb or leave the garden.',
  },
  combat: {
    safe: 'untouchable window',
    cooldown: 'dash cooldown',
    counter: 'counter damage',
    counterWindow: 'counter window',
    attack: 'Hold {attack}: your bee steers to the enemy you look at and strikes once in reach.',
    dodge: '{dash} at the right moment: the attack misses and you hit harder for a moment.',
    guard: 'Holding {guard} while walking means standing guard. Bites hurt {share} less.',
    behind:
      'Every insect wears plates. A sting from behind goes in between them and does {factor} times the damage; from the front it is parried.',
    breakFree: 'If you are grabbed or caught in a web, tap repeatedly to break free.',
    ball: 'A single bee rarely beats a hornet. Cling to it with {guard}: once eight bees hold on, the ball passes {degrees} °C and the hornet dies. Seven are not enough. Holding {warm} while clinging heats the ball faster. The hornet can shake some of you off, so hold on again.',
  },
  duel: {
    title: 'Bee against bee',
    circle:
      'Robber bees circle you and dart in to sting. Keep turning with them, dodge the dart with {dash} and strike back.',
    clasp:
      'With {guard} you clasp a robber. You tumble together through the air; tap {attack} to get on top. Whoever wins puts in the deciding sting.',
    venom: 'Venom slows down whoever was stung. It wears off after a few seconds.',
  },
  death: {
    down: 'At zero health you stay down for {n} seconds. Another bee can revive you in 4 seconds by holding {use}, or carry you home with {guard}. Until then you lie where you fell and cannot move.',
    call: 'While down, call for help with {use}. Players nearby get your place as a task, and up to two bots set out if any are near. They reach you on the ground, on a flower, in the water and on every side of the comb.',
    first:
      'Someone wounded comes before all other work: beside them {use} always means help, even on a flower full of nectar.',
    reward: 'Saving someone earns 14 skill, for the same bee once in five minutes.',
    end: 'If nobody comes, that life ends and you get a Life Card you can save as an image. Beside it you see which of your records you broke, or how much was missing.',
    reborn:
      'You are born again from a new egg. Half of your skill and one ability of your choice carry over. In every job the best that you ever passed on counts, so a short life takes nothing away. Your bee and your hornet pass on separately. Whoever knows the game starts at the entrance, ready to fly; in bad weather, on the comb.',
    disconnect: 'If your connection drops outside, your bee flies home by itself, and nothing can hurt it on the way.',
  },
  hornet: {
    intro:
      'You can choose the hornet at the start. For every {players} players in the meadow one more place for a hornet opens, and bots see to it that there are {n} bees for each of them. Your bee and your hornet are separate characters and both are saved.',
    shield:
      'A shield beside the name of a bee means that its player is new. You cannot hunt it yet, unless it has stung a hornet.',
    nestAlt: 'The hornet nest in a fallen log',
    nestCaption: 'The nest is inside the fallen log at the forest edge.',
    hunt: 'Hunt',
    huntNote:
      'At the hive entrance, look at a bee and hold {guard}. Hurt bees are easier to grab, so bite first with {attack}.',
    hold: 'Hold on',
    holdNote: 'Your prey struggles. Hold it for ten seconds and it is yours.',
    feed: 'Feed the nest',
    feedNote: 'Bring it to the larvae. In return you drink their secretion, your fastest source of energy.',
    steal: 'Steal honey',
    stealNote: 'Enter the hive and work on honey cells. This is your deadliest job.',
    clinging:
      'Bees that cling to you sting and heat you up. Shake several off at once with {dash} and bite single ones with {attack}. Above {degrees} °C you lose health every second.',
    spider: 'Webs hold you too. You can attack the web spider, but it strikes back: dodge with {dash}.',
    resin: 'Bees seal the entrance with resin. The more there is, the slower you squeeze through.',
    energy: 'Far from the nest, tree sap and flowers also give energy.',
    tasksTitle: 'The tasks of a hornet',
    tasks:
      'They earn skill and points like those of a bee, and more when they are dangerous. After every catch the next task is to feed the nest.',
    nestTitle: 'The year of the nest',
    combAlt: 'The round paper comb of the hornets with white larvae in its cells',
    combCaption: 'The comb inside the log. With every storey it gets wider, and more larvae look out of the cells.',
    nest: 'A young queen founds the nest in spring, and about ten minutes later the first workers hatch. Every prey that is fed makes it grow, and yours counts {n} times as much as that of a bot. A storey that is finished stays. At the end of autumn the frost ends the nest, and it stands empty until spring.',
    storey: 'Storey',
    prey: 'Prey it takes',
    juice: 'Most secretion',
    nestGain:
      'With every storey more workers hatch and the larvae give more secretion. Everybody who has brought prey for it gets {xp} skill when it is finished. A fallen worker is replaced after {slow} in the smallest nest and after {fast} in the largest.',
    winter: 'In winter the nest gives you nothing. Use a mild hour to steal honey from the hive.',
  },
  chat: {
    intro:
      'Press {chat}, or the speech bubble on a touch screen. Tab changes the channel, Enter sends, Esc closes. Your bee waits where it is while you write.',
    channel: 'Channel',
    who: 'Who reads it',
    any: 'All channels together. What you write here goes to “{all}”.',
    all: 'Everyone in the meadow.',
    side: 'Only your own side. Bees and hornets cannot read each other here.',
    party: 'Only your party.',
    family: 'Only your family. Here honey bees and hornets can read each other.',
    news: 'What has happened: arrivals, deaths, new titles, colony events. Nobody writes here.',
    name: 'Press a name to add the player as a friend, to invite, report or block them.',
    rules:
      'Before your first message the game asks in which year you were born and shows the rules of the chat. Only your age group is stored. The chat is open from the age of {age}, and later in some countries. The privacy policy lists them.',
    reports:
      'The owner of the game looks at every report, within {hours} hours if possible. Names can be reported as well: in the Honey League, and in the window “{friends}”.',
    manners:
      'Whoever is reported by several players cannot write for a while. Links are not sent and swear words are covered.',
    off: 'The chat can be switched off under Settings → Interface.',
  },
  news: {
    intro: 'The latest changes to the game, the newest first.',
    january: 'January 2027',
    lively:
      'Thirteen new tasks with animals, bees and places of their own. Lead young bees on their first flight, follow the scent of a lost sister, cut a bee out of a web, or find the robber among the visitors.',
    outside: 'Seven of ten tasks lead outside now, by day and at night, and work on the comb is shorter.',
    nights:
      'Nights are shorter: they last {night}. The moon and the open flowers give light, and there are tasks for the night.',
    reeds: 'Reeds in the pond: fly between them, or land on them.',
    shared:
      'Two players at one screen share their tasks. Whatever one of them does counts for both, and both get the whole reward.',
    window:
      'The window “Together”: everything that two players can do with each other right now, and what the rest is waiting for.',
    activities:
      'Four new activities for two: a heavy load, a lantern for the night, a convoy of young bees, and a duet of wings.',
    contests: 'Friendly contests: a duel through rings, a duel for pollen, and tag.',
    adventures:
      'Adventures: three stories for two bees, in four chapters each. At the end there is a flower for both and a page in the album.',
    takeoff:
      'One press of the fly key is enough: your bee takes off as soon as it can, and the game says what keeps it on the ground. Cold now delays a flight only by a few seconds.',
    way: 'In the hive the mark, the task card and the small map show on which side of which comb your goal is.',
    gathering:
      'Gathering shows how far you are, and tells you when a flower is empty, when your load is full, and when all of it is stored.',
    warming: 'Friends in a party can warm each other.',
    ears: 'Two players at one screen each hear their own half of the game: an ear for each.',
    privacy: 'A privacy policy and terms of use, in plain words.',
    erase: 'Delete your account with everything that belongs to it: in the settings, or on a page of its own.',
    rules:
      'Before the first message the chat asks for your age and shows its rules. Names can be reported as well, and every report is looked at.',
    words: 'The filter for swear words leaves harmless words and names alone.',
    champions:
      'Every week and every year of the colony ends with a summary and prizes. The best player of the week wears a crown for seven days.',
    swarm:
      'The swarm: in a crowded spring the old queen moves out with half of the bees, and you escort her to a hollow tree.',
    queens: 'Young queens grow up in cells of their own, and it is you who raises them.',
    winter: 'A real winter, with snow in the entrance, numb bees, nights of frost and a mouse.',
    nest: 'The nest of the hornets begins small in spring and grows with every prey. The tasks of hornets earn points now.',
    worn: 'Cells of the comb break with age and in frost, and builders mend them.',
    family:
      'Families: up to twelve players who stay together for good, with a name, a seal, a level and a place in the league.',
    corner: 'Every family has a corner in the comb. Whoever is not playing sleeps there beside the others.',
    goals: 'Three goals of your own every week, and one that the whole family reaches together.',
    bond: 'A bond between two players, which grows while they play side by side. Each of its five steps gives them something.',
    tasksForTwo:
      'Six activities for two: a relay race, nectar from mouth to mouth, a dance that leads the other one, decoy and strike, a cluster, and a guarded harvest.',
    lineage:
      'Your lineage: a level made of all your lives that never falls, and a tree that makes every new bee a little stronger.',
    notebook: 'A notebook for the first time of everything, and an album with the cards of your lives.',
    looks: 'Emblems, shimmering wings, flowers and trails to wear. The level of your lineage opens them.',
    abilities: 'Abilities are spread over the whole life now, and half of your skill passes on instead of a quarter.',
    young: 'Young bees get more tasks outside, and every age gets more of its own work.',
    couch: 'Two players at one screen, side by side: one with the keyboard, one with a gamepad, or both with gamepads.',
    people: 'Several people in one browser, each with a life of their own, and a profile without a chat for children.',
    tv: 'A setting for the television: everything is large enough to read from the sofa.',
    gamepad: 'Play with a gamepad: all actions, all menus and the chat. Every text shows the buttons of your pad.',
    protection: 'New players are protected: for {hours} hours hornets and robber bees leave them alone.',
    devices: 'Your bee on several devices, and a code that brings it back when you have lost them all.',
    connection:
      'A lost connection costs no life: your bee flies home unharmed. If a life ends while you are away, its card waits for you.',
    inheritance:
      'Bee and hornet pass on their skills separately, and a short life no longer reduces what a long one has left.',
    stores: 'The stores grow with the colony. Many good nurses no longer mean hunger in winter.',
    fair: 'A dance earns skill for its first three rounds and for every bee that learns the way, a rescue once in five minutes for the same bee.',
    helpers: 'Helpers find the wounded on every side of the comb.',
    december: 'December 2026',
    help: 'Helpers no longer circle around the wounded. They save you on flowers and in the water too, and whoever is down lies still.',
    pause: 'A new pause menu, and Esc closes only what is open.',
    surge: 'Royal jelly: a drop after some tasks makes you fast and tough for a short time.',
    storm: 'The storm front, a colony event: be home before it arrives.',
    chat: 'A chat with channels for everyone, your side and your party.',
    league: 'The Honey League has a hundred places, six tiers and badges beside the names.',
    synergies: 'Pairs of abilities with an extra effect.',
    flowers: 'Golden dew, and a bonus for visiting different flowers in one flight.',
    death: 'The Life Card compares you with your own records, and a race runs against your best flight.',
    away: 'You can step away for longer: the game asks only after {minutes} minutes.',
  },
  settings: {
    intro: 'When you open settings in the game, the view stays beside them so you see each change at once.',
    tab: 'Tab',
    what: 'What is there',
    camera: 'Distance, field of view, height, shoulder offset, follow smoothness, look speeds, shake and banking.',
    graphics: 'Quality, resolution, shadows, grass, fur, depth of field, frame limit and meter.',
    controls: 'Key binding, gamepad, landing and attack assist, sprint lock, button size, left-handed layout.',
    players: 'The second player, who plays with what, which half is on which side, who hears what, and the television.',
    sound: 'Separate levels for effects, wing buzz, nature and interface.',
    interface:
      'Display size, arrows to the goal, names, chat, damage numbers, compass, tips, colour-blind colours, reduced motion.',
  },
  questions: {
    account: 'Is it paid? Do I need an account?',
    accountAnswer:
      'No. You begin at once, and your bee belongs to the browser you play in. To play on another device as well, open the pause menu, choose “Other devices”, and scan the picture there or type the code. Your bee is always on the device you opened last. The same window gives you a code to write down. It brings your account back even when you have lost all your devices.',
    login: 'How do I keep my progress with a login?',
    loginAnswer:
      'If the start screen shows “Sign in”, choose one of the ways there; you can also do it later in the settings under “Account”. Nothing is lost: the login is added to the bee you have. Sign in the same way on another device, and your lineage, album, friends and settings are there. One login opens up to {n} players, so a whole family can share it; a child always comes along with a grown-up. There is never a password, and a login can be removed at any time.',
    takeoff: 'Why does my bee not take off?',
    takeoffAnswer:
      'Press {up} once and read what the game says. Usually the wings are cold or wet, and your bee takes off by itself after a few seconds. Without energy it has to drink or rest first.',
    connection: 'What happens when my connection drops?',
    connectionAnswer:
      'Outside, your bee flies home by itself, and nothing can hurt it on the way. If you are back within a minute, you go on where it is; later it sleeps at home. If it was wounded or caught before, that goes on, and helpers come as usual. Should it die while you are away, you see its card at your next visit and still choose what passes on.',
    gamepad: 'Can I play with a gamepad?',
    gamepadAnswer:
      'Yes, from the name on the start screen to the end of a life and into the next one. The gamepads of the usual consoles are recognised, others can be set up in a minute. Connect it by cable or Bluetooth, then press a button: browsers hide a gamepad until you do. It works on computers, tablets and phones.',
    couch: 'Can two of us play on one computer?',
    couchAnswer:
      'Yes. Choose “Two players” on the start screen: the screen divides, each of you has a bee, and you do your tasks together. You need at least one gamepad, because keyboard and mouse belong to one of you. Two games need more power than one. If the picture is not smooth, lower the quality under Settings → Graphics.',
    duo: 'What can two of us do together?',
    duoAnswer:
      'At one screen you have the same tasks anyway. The key J opens the window “Together” with everything else: {activities} activities for two, {contests} friendly contests, and {adventures} adventures in four chapters. Whatever is possible right now begins with one press, and at two screens as soon as the other one says yes.',
    child: 'Can my child play?',
    childAnswer:
      'The chat is for players from the age of {age}, in some countries later. For a younger child who plays beside you there is a profile without a chat: press the name at the top of the start screen and choose “Child”. Enemies then do half the damage, strangers cannot send invitations, and hornets that are players cannot hunt the bee.',
    strength: 'Are players who have been here for long stronger than me?',
    strengthAnswer:
      'A little. A full tree of inheritance makes a bee about a quarter stronger, and it takes many lives to fill it. New players are protected at first, and whoever beats a player more than {n} levels below gets no points for it. The race of the Honey League begins again every Monday, for everybody at zero.',
    friend: 'How do I play with a friend?',
    friendAnswer:
      'Open “Party and friends” (key Y, or the pause screen). Send the link: whoever opens it is born in the cell next to yours and is in your party at once. Players who are already in the meadow are in the list and can be invited there. Up to six on the same side form a party and see each other everywhere: with name, health and distance on the screen, on the compass and on the map. The key J shows everything that you can do together: shared tasks, activities for two, contests and adventures. A party ends with the evening; if you want to stay together for good, found a family.',
    block: 'How do I add friends, and how do I stop invitations?',
    blockAnswer:
      'In the same window, press the person with the plus beside a name. When the other player says yes, both see each other in the list of friends and get a message when the friend joins. Invitations can come from everyone, only from friends, or from nobody. A blocked player can neither invite you nor ask to be your friend, and does not learn about it.',
    players: 'How many can play?',
    playersAnswer:
      'Up to {n} at the same time. The meadow grows with its players: every newcomer opens more places on both sides, so there is always room for a friend. Bots fill the gaps, so that there are usually at least {bees} bees. A bot has the word “bot” beside its name.',
    away: 'What happens when I leave my device?',
    awayAnswer:
      'After {minutes} minutes without a sign of life the game asks whether you are still there. If nobody answers within {seconds} seconds, your bee goes home to sleep and leaves its place to someone else. Nothing is lost: wake it up when you are back. When the meadow is nearly full, the game asks sooner.',
    slow: 'It runs slowly. What can I do?',
    slowAnswer: 'Lower the quality under Settings → Graphics. Grass and fur make the biggest difference.',
    lost: 'I cannot find my task.',
    lostAnswer:
      'Follow the icon on the compass. From afar you see a beam of light, up close a blinking flower or cell. In the hive the mark also says on which side of which comb it is. If it does not work out, ask for another task.',
    privacy: 'What do the operators of the game see?',
    privacyAnswer:
      'Your name, your bee and all it has reached, friends, party and family, what you write in the chat, and for every visit when it was, your internet address, your country and the kind of device. If you sign in, they see with which service, but not who you are there. Your e-mail address is not stored, and there is no password and no advertising. The privacy policy says what each of these is good for and when it is deleted.',
    erase: 'How do I delete my account?',
    eraseAnswer:
      'In the settings under “Account”, or on the page “Delete account”, which also works without the game. Everything that belongs to the account goes at once, on all devices, and nobody can bring it back.',
    browsers: 'Which browsers work?',
    browsersAnswer: 'Current versions of Chrome, Safari, Firefox and Edge with WebGL 2.',
  },
  source: {
    public:
      'The source code of COLONYTE is public on GitHub. You can read it, run it on your own computer and propose improvements.',
    license:
      'It is source-available under a non-commercial license: copies of the game may not be published, sold or used to earn money.',
    licenseLink: 'License',
    contribute: 'How to contribute',
    notices: 'Third-party notices',
  },
};
