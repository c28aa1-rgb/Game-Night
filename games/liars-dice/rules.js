'use strict';

const faces = [2, 3, 4, 5, 6];
const minimum = (bid, face) => bid ? bid.qty + Number(face <= bid.face) : 1;
const matches = (die, face) => die === 1 || die === face;

module.exports = { faces, minimum, matches };
