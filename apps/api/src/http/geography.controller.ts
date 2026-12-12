import { Controller, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract, type ProblemCode } from '@knowscroll/contracts';
import {
  READ_OWN_GEOGRAPHY,
  READ_OWN_DELTAS,
  READ_OWN_EMERGING,
  READ_OWN_PLACE_CONCEPTS,
  READ_OWN_PLACE_GROUPS,
  READ_OWN_FACET_SCROLLS,
  type ReadOwnGeography,
  type ReadOwnDeltas,
  type ReadOwnEmerging,
  type ReadOwnPlaceConcepts,
  type ReadOwnPlaceGroups,
  type ReadOwnFacetScrolls,
} from '@knowscroll/backend/modules/geography';
import { READ_SYSTEM_FINDS, type SystemFindsResult } from '@knowscroll/backend/modules/experience';
import { authorityOf } from './callers.js';
import { problem } from './problems.js';
import { admittedCaller } from './scope-guard.js';

type ReadRefusal = Extract<Awaited<ReturnType<ReadOwnGeography>>, { kind: 'refused' }>['reason'];
const refusalProblems: Record<ReadRefusal, ProblemCode> = {
  scope_refused: 'UNIVERSE_UNAVAILABLE',
  // A foreign system and an unknown system are indistinguishable.
  selection_not_found: 'NOT_FOUND',
};
type FacetScrollsRefusal = Extract<Awaited<ReturnType<ReadOwnFacetScrolls>>, { kind: 'refused' }>['reason'];
const facetScrollsProblems: Record<FacetScrollsRefusal, ProblemCode> = {
  scope_refused: 'UNIVERSE_UNAVAILABLE',
  // Another person's region, a place that is not a region and an unknown id are indistinguishable.
  region_not_found: 'NOT_FOUND',
};

/** Current own-world reads. No route requests cartography or acknowledges a transition. */
@Controller()
export class GeographyController {
  constructor(
    @Inject(READ_OWN_GEOGRAPHY) private readonly readGeography: ReadOwnGeography,
    @Inject(READ_OWN_DELTAS) private readonly readDeltas: ReadOwnDeltas,
    @Inject(READ_OWN_EMERGING) private readonly readEmerging: ReadOwnEmerging,
    @Inject(READ_OWN_PLACE_CONCEPTS) private readonly readPlaceConcepts: ReadOwnPlaceConcepts,
    @Inject(READ_OWN_PLACE_GROUPS) private readonly readPlaceGroups: ReadOwnPlaceGroups,
    @Inject(READ_SYSTEM_FINDS)
    private readonly readSystemFinds: (
      authority: ReturnType<typeof authorityOf>,
      input: unknown,
    ) => Promise<SystemFindsResult>,
    @Inject(READ_OWN_FACET_SCROLLS) private readonly readFacetScrolls: ReadOwnFacetScrolls,
  ) {}

  @Implement(apiContract.geography.read)
  readRoute(@Req() request: Request) {
    return implement(apiContract.geography.read).handler(async ({ input }) => {
      const result = await this.readGeography(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(refusalProblems[result.reason]);
      return result.snapshot;
    });
  }

  @Implement(apiContract.geography.deltas)
  deltasRoute(@Req() request: Request) {
    return implement(apiContract.geography.deltas).handler(async ({ input }) => {
      const result = await this.readDeltas(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(refusalProblems[result.reason]);
      return result.deltas;
    });
  }

  @Implement(apiContract.geography.emerging)
  emergingRoute(@Req() request: Request) {
    return implement(apiContract.geography.emerging).handler(async ({ input }) => {
      const result = await this.readEmerging(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(refusalProblems[result.reason]);
      return result.emerging;
    });
  }

  @Implement(apiContract.geography.placeConcepts)
  placeConceptsRoute(@Req() request: Request) {
    return implement(apiContract.geography.placeConcepts).handler(async ({ input }) => {
      const result = await this.readPlaceConcepts(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(refusalProblems[result.reason]);
      return result.concepts;
    });
  }

  /** The person's own superclusters and clusters (#871): a read, never a command; a friend's visit has none. */
  @Implement(apiContract.geography.placeGroups)
  placeGroupsRoute(@Req() request: Request) {
    return implement(apiContract.geography.placeGroups).handler(async ({ input }) => {
      const result = await this.readPlaceGroups(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(refusalProblems[result.reason]);
      return result.groups;
    });
  }

  /** A system's Reels and Scrolls (#697): a read, never a command. */
  @Implement(apiContract.geography.systemFinds)
  systemFindsRoute(@Req() request: Request) {
    return implement(apiContract.geography.systemFinds).handler(async ({ input }) => {
      const result = await this.readSystemFinds(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(result.code);
      return result.finds;
    });
  }

  /** The Scrolls the person read under one of their own regions' facet (#977): a read, never a command; a friend's visit has none. */
  @Implement(apiContract.geography.facetScrolls)
  facetScrollsRoute(@Req() request: Request) {
    return implement(apiContract.geography.facetScrolls).handler(async ({ input }) => {
      const result = await this.readFacetScrolls(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(facetScrollsProblems[result.reason]);
      return result.facetScrolls;
    });
  }
}
