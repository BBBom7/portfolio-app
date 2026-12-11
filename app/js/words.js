/**
 * Plain English words for the suggested passphrase: short, common and easy to spell. The list was written for
 * this app. Five words picked at random from it give over 50 bits, before the slow key derivation.
 *
 * @module app/words
 */
export const WORDS = `
able about above acorn actor adult after again agent agree ahead alarm album alert alike alive alley allow almond
alone alpha also altar amber amount ample anchor angel angle ankle answer antler anvil apple april apron arch arena
argue armor army arrow artist ascot aside aspen atlas atom attic audio august aunt autumn avid awake award away axis
baby back bacon badge bagel baker balm bamboo banana band banjo bank barn barrel basil basin basket batch bath beach
bead beam bean bear beard beat beaver become bed beef bell belt bench berry best better bicycle bird birth biscuit
black blade blanket blast blaze blend bless blink block bloom blue blush board boat body bolt bonus book boost boot
border bottle bottom bounce bowl box brain branch brass brave bread break breeze brick bridge brief bright bring brisk
broad broom brother brown brush bubble bucket buddy budget buffalo build bulb bundle bunny burst bus bush butter
button buyer cabin cable cactus cage cake calm camel camera camp canal candle candy canoe canvas canyon cape captain
car caramel carbon card cargo carpet carrot cart carve case cash castle casual cat catch cattle cause cedar ceiling
celery cellar cement census center chain chair chalk champ change chapter charm chart chase cheek cheese chef cherry
chess chest chew chief child chili chimney chin chip choice chorus chrome cider cinema circle citrus city civic claim
clap class clay clean clear clerk clever click cliff climb clinic clock close cloth cloud clover club clue coach coast
cobalt cocoa coconut code coffee coil coin cold collar color column comet comic common copper coral cord corner cosmic
cotton couch count county couple course cousin cover coyote crab craft crane crater crayon cream creek crest crew
cricket crisp crop cross crowd crown cruise crumb crystal cube cup curb curl current curtain curve cushion custom
cycle daily dairy daisy dance dapper dash data dawn day deal dear debate decade deck deer delta denim dentist depth
desert design desk detail dew dial diamond diary diesel diet dig dime dinner dish dock doctor dog doll dolphin domain
donkey door dose double dough dove down dozen draft dragon drama draw dream dress drift drill drink drive drop drum
dry duck dune dusk dust duty eagle eager early earth easel east easy echo edge editor eight elbow elder elm ember
emblem empty end energy engine enjoy enter entry envoy equal era errand essay even event ever every exact exam
example exit expert extra eye fable fabric face fact fair fairy fall fame family fan fancy farm fast father fawn feast
feather fence fern ferry festival few fiber field fig figure file film final finch find fine finger finish fir fire
first fish five fix flag flame flash flat flavor fleet flint float flock floor flour flow flower fluid flute fly foam
focus fog fold folk food foot forest fork form fort forum fossil found fox frame free fresh friend frog front frost
fruit fuel full fun funny fur future gain galaxy game garden garlic gate gaze gear gem general gentle giant gift
ginger giraffe give glad glass glide globe glove glow glue goal goat gold golf good goose grace grain grand grape
graph grass gravel gray great green grid grill grin grip grove grow guard guess guest guide guitar gull gym habit hail
hair half hall hammer hand happy harbor hard harp harvest hat hawk hay hazel head heart heat hedge heel hello helmet
help herb hero hidden high hill hint hip hobby hold hollow home honey hood hook hope horn horse host hotel hour house
hover hub huge human humble humor hurry hut ice icon idea igloo image inch index indoor ink inlet inn input insect
inside iris iron island item ivory ivy jacket jade jam jar jazz jeans jelly jet jewel job join joke jolly journey joy
judge juice july jump june jungle junior just kayak keen keep kettle key kick kid kind king kiosk kit kitchen kite
kitten kiwi knee knife knit knob knot koala label lab lace ladder lake lamp land lane lantern lap large laser last
late laugh lava lawn layer leaf lean learn leather left leg lemon lend lens level lever library lid life lift light
lilac lily lime limit line linen link lion list little live lizard loaf lobby local lock lodge loft log logic long
loop lotus loud lounge love low loyal lucky lumber lunar lunch lynx magic magnet maid mail main major make mall mango
manor many map maple marble march margin marine mark market marsh mask mason match math matter may mayor meadow meal
measure medal melon melt member memory menu merit merry mesh metal meter method middle mild milk mill mind mint minute
mirror mist mix mobile model modern moment monday money monkey month moon moose more morning moss most mother motor
mount mouse mouth move movie much mud muffin mug mule museum music must mutual nail name napkin narrow nation native
nature navy near neat neck need needle nest net never new news next nice nickel night nine noble noise noon north
nose note novel now number nurse nut oak oasis oat object ocean october odd offer office often oil olive omega once
onion only onyx open opera orange orbit orchid order organ origin other otter ounce outer oval oven over owl owner
oyster pace pack paddle page paint pair palace palm pan panda panel pantry paper parade parcel park parrot part party
pass pasta patch path patio pause paw peace peach peak pear pearl pebble pecan pedal pen pencil penny people pepper
perch period person pet phone photo piano picnic piece pier pigeon pillow pilot pine pink pipe pitch pivot pizza place
plain plan planet plant plate play plaza plenty plot plum plus pocket poem poet point polar pole polish pond pony pool
poppy porch port post pot potato pouch powder power press pretty price pride print prize produce profit proof proud
pulse pump pumpkin pupil puppy purple purse puzzle quail quart queen quest quick quiet quill quilt quiz quote rabbit
race rack radar radio raft rail rain raise rally ramp ranch range rapid rare raven reach read ready real reason rebel
recipe record red reef refill region relax relay remedy rent repair reply rescue resort rest result return reward
rhyme ribbon rice rich ride ridge right ring ripe rise river road roast robin robot rock rocket role roof room root
rope rose round route row royal rubber ruby rug rule run rural rush rust saddle safe sage sail salad salmon salon
salt same sample sand satin sauce save scale scarf scene scent school science scout screen script sea seal search
season seat second secret seed seek select sell senior sense series serve set seven shade shadow shape share sharp
shed sheep sheet shelf shell shield shift shine ship shirt shoe shop shore short show shrub side sign signal silk
silver simple sing sister site six size skate sketch ski skill skin sky slate sled sleep slice slide slim slope slow
small smart smile smoke smooth snack snail snow soap soccer sock soda sofa soft soil solar solid solo song soon sound
soup south space spare spark speak speed spell spice spider spin spirit spoon sport spot spray spring spruce square
squid stable stack staff stage stair stamp stand star start state station stay steak steam steel stem step stew stick
still stone stool stop store storm story stove straw stream street string strong studio study style sugar suit summer
sun sunny sunset super sure surf swan sweet swift swim swing switch symbol syrup table tail talent talk tall tank tape
target task taste taxi tea teach team teapot tell ten tennis tent term test text thank theory thing think third thorn
thread three thumb thunder ticket tide tiger tile timber time tiny tip title toast today toe token tomato tone tool
tooth top topic torch total touch tour towel tower town toy track trade trail train travel tray treat tree trend
trial tribe trick trim trip trophy truck true trumpet trunk trust truth try tuba tube tulip tuna tunnel turkey turn
turtle twelve twenty twig twin two type umbrella uncle under unicorn union unique unit until upper urban use useful
usual valley value van vanilla vapor vase vast velvet vendor venue verb verse very vessel vest video view villa
village vine vinyl violet violin visit visual vivid voice volume vote voyage wagon waffle wage wait walk wall walnut
want warm wash watch water wave wax way wealth weather weave web wedge week weekend weight welcome well west whale
wheat wheel when whisk white whole wide wife wild will willow win wind window wine wing winter wire wise wish wolf
wonder wood wool word work world worth wrap wren wrist write yard yarn year yellow yes yoga yogurt young youth zebra
zero zest zinc zone zoo
`.trim().split(/\s+/);
